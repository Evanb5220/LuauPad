#include "Luau/Compiler.h"
#include "Luau/Frontend.h"
#include "Luau/BuiltinDefinitions.h"
#include "Luau/TypeInfer.h"
#include "Luau/ToString.h"
#include "lua.h"
#include "lualib.h"
#include "json.hpp"
#include <iostream>
#include <chrono>
#include <set>
using namespace std;
using J=nlohmann::json;
using Clock=chrono::steady_clock;
#include "lookup.hpp"
void sendEvent(J j){cout<<j.dump(-1,' ',true,J::error_handler_t::replace)<<endl;}
struct Source: Luau::FileResolver {
    string code;
    optional<Luau::SourceCode> readSource(const string& name) override {
        if(name=="main")return Luau::SourceCode{code,Luau::SourceCode::Script};
        return nullopt;
    }
};
void analyze(string code){
    using namespace Luau;
    Source file; file.code=code;
    NullConfigResolver cfg;cfg.defaultConfig.mode=Mode::Strict;
    FrontendOptions opts; opts.retainFullTypeGraphs=true;
    Frontend f(&file,&cfg,opts);
    registerBuiltinGlobals(f,f.globals);
    f.loadDefinitionFile(f.globals,f.globals.globalScope,"declare function input(prompt: string?): string","pad",false);
    freeze(f.globals.globalTypes);
    auto result=f.check("main");
    J issues=J::array(),types=J::array();
    for(auto& e:result.errors){
        auto l=e.location;
        issues.push_back({l.begin.line,l.begin.column,l.end.line,l.end.column,Luau::toString(e)});
        if(issues.size()>100)break;
    }
    if(auto m=f.moduleResolver.getModule("main")){
        for(auto& pair:m->astTypes){
            auto a=pair.first; auto l=a->location;
            if(a->is<AstExprLocal>()||a->is<AstExprGlobal>()||a->is<AstExprIndexName>())
                types.push_back({l.begin.line,l.begin.column,l.end.column,Luau::toString(pair.second).substr(0,300)});
            if(types.size()>15000)break;
        }
        for(auto& scope:m->scopes)for(auto& b:scope.second->bindings){
            auto l=b.second.location;
            types.push_back({l.begin.line,l.begin.column,l.end.column,Luau::toString(b.second.typeId).substr(0,300)});
        }
    }
    sendEvent({{"event","analysis"},{"issues",issues},{"types",types}});
}
size_t used=0,peak=0,limit=0;
void* allocate(void*,void* p,size_t old,size_t n){
    if(!p)old=0;
    if(!n){free(p);used-=old;return nullptr;}
    if(used-old+n>limit)return nullptr;
    auto q=realloc(p,n);
    if(q){used=used-old+n;peak=max(peak,used);}
    return q;
}
Clock::duration waiting{};
string receive(){
    auto t=Clock::now();string s;
    if(!getline(cin,s))exit(0);
    waiting+=Clock::now()-t;
    return s;
}
int readInput(lua_State* L){
    sendEvent({{"event","input"},{"prompt",string(luaL_optstring(L,1,"")).substr(0,4000)}});
    auto s=receive();lua_pushlstring(L,s.data(),s.size());return 1;
}
int remaining;
size_t budget = 4 * 1024 * 1024;
int output(lua_State* L){
    if(remaining<=0)return 0;
    string s;int count=lua_gettop(L);
    for(int i=1;i<=count&&s.size()<16384;i++){
        size_t len;auto v=luaL_tolstring(L,i,&len);
        if(i>1)s+='\t';
        s.append(v,min(len,size_t(16384)));lua_pop(L,1);
    }
    if(s.size()>budget)s.resize(budget);
    budget-=s.size();
    if(!budget)remaining=0;
    sendEvent({{"event","print"},{"text",s}});
    remaining-=1+int(count_if(s.begin(),s.end(),[](char c){return c=='\n';}));
    if(remaining<=0)sendEvent({{"event","notice"},{"text","Output limit reached. Further prints suppressed."}});
    return 0;
}
string value(lua_State* L,int i,int level=0){
    int type=lua_type(L,i);
    if(type==LUA_TBOOLEAN)return lua_toboolean(L,i)?"true":"false";
    if(type==LUA_TNUMBER){char buf[50];snprintf(buf,sizeof(buf),"%.14g",lua_tonumber(L,i));return buf;}
    if(type==LUA_TSTRING){size_t n;auto p=lua_tolstring(L,i,&n);return "\""+string(p,min(n,size_t(180)))+"\"";}
    if(type==LUA_TTABLE&&!level&&lua_checkstack(L,5)){
        int idx=lua_absindex(L,i);string r="{";lua_pushnil(L);
        while(lua_next(L,idx)){
            r+=value(L,-2,1)+" = "+value(L,-1,1)+", ";lua_pop(L,1);
            if(r.size()>240){lua_pop(L,1);r+="…";break;}
        }
        return r+"}";
    }
    return lua_typename(L,type);
}
set<int> breaks;
int lastLine=-1,lastDepth=-1,target=0;
string mode="continue";
void step(lua_State* L,lua_Debug* ar){
    int line=ar->currentline,d=lua_stackdepth(L);
    if(line<=0||(lastLine==line&&lastDepth==d))return;
    lastLine=line;lastDepth=d;
    if(!breaks.count(line)&&mode!="into"&&!(mode=="over"&&d<=target)&&!(mode=="out"&&d<target))return;
    J frames=J::array();
    for(int i=0;i<min(d,60);i++){
        lua_Debug info{};
        if(!lua_getinfo(L,i,"nl",&info))break;
        J vars=J::array();
        for(int n=1;n<=150;n++){
            const char* name=lua_getlocal(L,i,n);if(!name)break;
            vars.push_back({name,value(L,-1)});lua_pop(L,1);
        }
        frames.push_back({{"line",info.currentline},{"name",info.name?info.name:"main"},{"vars",vars}});
    }
    sendEvent({{"event","paused"},{"line",line},{"frames",frames},{"memory",used}});
    mode=receive();target=d;
}
int main(){
    try{
        string raw;if(!getline(cin,raw))return 1;
        auto req=J::parse(raw);string code=req.at("code");
        if(req.value("op",string())=="lookup"){sendEvent(lookup::scan(code,req.at("from"),req.at("to")));return 0;}
        if(req.value("check",false)){analyze(code);return 0;}
        limit=size_t(req.value("memory",64))*1024*1024;
        remaining=req.value("output",2000);
        for(int n:req["breaks"])breaks.insert(n);
        if(req.value("debug",false))mode="into";
        bool debugging=!breaks.empty()||mode=="into";
        auto L=lua_newstate(allocate,nullptr);
        if(!L)throw runtime_error("Unable to initialize VM");
        luaL_openlibs(L);
        lua_pushcfunction(L,readInput,"input");lua_setglobal(L,"input");
        lua_pushcfunction(L,output,"print");lua_setglobal(L,"print");
        luaL_sandbox(L);luaL_sandboxthread(L);
        Luau::CompileOptions opts;opts.debugLevel=2;opts.optimizationLevel=debugging?0:1;
        auto bytes=Luau::compile(code,opts);
        int rc=luau_load(L,"@script",bytes.data(),bytes.size(),0);
        if(debugging){lua_callbacks(L)->debugstep=step;lua_singlestep(L,1);}
        auto t=Clock::now();
        if(!rc)rc=lua_pcall(L,0,0,0);
        double ms=chrono::duration<double,milli>(Clock::now()-t-waiting).count();
        if(rc)sendEvent({{"event","error"},{"text",lua_tostring(L,-1)?lua_tostring(L,-1):"Runtime error"}});
        sendEvent({{"event","done"},{"ms",ms},{"memory",peak},{"ok",!rc}});
        lua_close(L);
    }catch(exception& e){sendEvent({{"event","error"},{"text",e.what()}});return 1;}
}
