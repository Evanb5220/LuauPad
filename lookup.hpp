#pragma once
#include "Luau/Parser.h"
#include "Luau/Lexer.h"
#include <map>

// Parse the whole buffer to preserve lexical scope around small selections.
// Source positions from Luau and the selection offsets are both UTF-8 bytes.
namespace lookup {
using namespace Luau;
struct Roles : AstVisitor {
    std::map<std::pair<unsigned,unsigned>,std::string> roles;
    void mark(Location l, const char* role) {
        roles[{l.begin.line,l.begin.column}] = role;
    }
    bool visit(AstTypeTable* n) override {mark(n->location,"tableType");return true;}
    bool visit(AstTypeReference* n) override {mark(n->location,"typeName");return true;}
    bool visit(AstType* n) override {return true;}
    bool visit(AstTypePack* n) override {return true;}
    bool visit(AstStatLocal* n) override {
        for(auto v:n->vars)mark(v->location,v->shadow?"shadow":"declaration");
        return true;
    }
    bool visit(AstStatLocalFunction* n) override {
        mark(n->location,"function"); mark(n->name->location,"functionName");
        return true;
    }
    bool visit(AstExprFunction* n) override {
        for(auto v:n->args)mark(v->location,"parameter");
        return true;
    }
    bool visit(AstStatFor* n) override {
        mark(n->location,"numeric"); mark(n->var->location,"numericVar");
        return true;
    }
    bool visit(AstStatForIn* n) override {
        mark(n->location,"iteration");
        for(auto v:n->vars)mark(v->location,"loopVar");
        return true;
    }
    bool visit(AstExprIfElse* n) override {mark(n->location,"expression");return true;}
    bool visit(AstExprLocal* n) override {mark(n->location,n->upvalue?"captured":"reference");return true;}
    bool visit(AstExprGlobal* n) override {mark(n->location,"global");return true;}
    bool visit(AstExprIndexName* n) override {mark(n->indexLocation,"field");return true;}

};
J scan(const std::string& code,size_t from,size_t to) {
    Allocator memory;
    AstNameTable names(memory);
    auto tree=Parser::parse(code.data(),code.size(),names,memory);
    Roles visitor;
    if(tree.root)tree.root->visit(&visitor);
    std::vector<size_t> starts{0};
    for(size_t i=0;i<code.size();++i)if(code[i]=='\n')starts.push_back(i+1);
    Lexer lexer(code.data(),code.size(),names);
    lexer.setSkipComments(false);
    J tokens=J::array();
    bool truncated=false;
    for(;;){
        const auto& token=lexer.next();
        auto type=token.type;
        if(type==Lexeme::Eof)break;
        auto a=token.location.begin,b=token.location.end;
        size_t start=starts.at(a.line)+a.column,finish=starts.at(b.line)+b.column;
        if(start>=to)break;
        if(finish<=from)continue;
        if(tokens.size()>=4000){truncated=true;break;}
        std::string kind=visitor.roles[{a.line,a.column}];
        if(type==Lexeme::Comment||type==Lexeme::BlockComment||type==Lexeme::BrokenComment)kind="comment";
        else if(type==Lexeme::RawString||type==Lexeme::QuotedString||type==Lexeme::BrokenString)kind="string";
        else if(type>=Lexeme::InterpStringBegin&&type<=Lexeme::InterpStringSimple)kind="interpolation";
        else if(type==Lexeme::Number)kind="number";
        else if(type==Lexeme::Name&&kind.empty())kind="name";
        tokens.push_back({a.line+1,code.substr(start,std::min<size_t>(finish-start,160)),kind});
    }
    return {{"event","lookup"},{"tokens",tokens},{"truncated",truncated},{"partial",!tree.errors.empty()}};
}
}
