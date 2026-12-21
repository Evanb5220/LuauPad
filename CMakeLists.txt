cmake_minimum_required(VERSION 3.21)
project(LuauPad LANGUAGES CXX C)
include(FetchContent)
set(LUAU_BUILD_CLI OFF CACHE BOOL "" FORCE)
set(LUAU_BUILD_TESTS OFF CACHE BOOL "" FORCE)
set(LUAU_BUILD_WEB OFF CACHE BOOL "" FORCE)
FetchContent_Declare(luau
    URL https://codeload.github.com/luau-lang/luau/tar.gz/refs/tags/0.680
    URL_HASH SHA256=f640c05950e62afc78ea2e83635e127c4a0b0c5e01b9320affd93a38f6aaba56)
FetchContent_MakeAvailable(luau)
file(DOWNLOAD https://raw.githubusercontent.com/nlohmann/json/v3.11.3/single_include/nlohmann/json.hpp
    "${CMAKE_CURRENT_BINARY_DIR}/json.hpp"
    EXPECTED_HASH SHA256=9bea4c8066ef4a1c206b2be5a36302f8926f7fdc6087af5d20b417d0cf103ea6 TLS_VERIFY ON)
add_executable(runner runner.cpp)
target_compile_features(runner PRIVATE cxx_std_17)
target_include_directories(runner PRIVATE "${CMAKE_CURRENT_BINARY_DIR}")
target_link_libraries(runner PRIVATE Luau.Analysis Luau.Compiler Luau.VM)
if(MSVC)
    target_compile_options(runner PRIVATE /utf-8 /bigobj)
endif()
install(TARGETS runner RUNTIME DESTINATION .)
install(FILES "${luau_SOURCE_DIR}/LICENSE.txt" "${luau_SOURCE_DIR}/lua_LICENSE.txt" DESTINATION licenses/luau)
