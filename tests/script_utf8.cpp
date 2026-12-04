#include "engine/native/script_runtime.hpp"
#include <cstdio>
#include <fstream>
#include <string>
int main(int argc,char** argv) {
    if(argc!=2)return 1;
    std::ifstream input(argv[1]);std::string hex;
    while(input>>hex) {
        if(hex.size()%2)return 2;
        std::string bytes;bytes.reserve(hex.size()/2);
        for(std::size_t i=0;i<hex.size();i+=2) {
            auto digit=[](char c)->int {return c>='0'&&c<='9'?c-'0':c>='a'&&c<='f'?c-'a'+10:-1;};
            int a=digit(hex[i]),b=digit(hex[i+1]);if(a<0||b<0)return 2;bytes.push_back((char)(a*16+b));
        }
        std::printf("%d\n",astra_script::validUtf8Source(bytes.data(),bytes.size())?1:0);
    }
    return input.eof()?0:3;
}
