/* Windows build of ../tools/bc7tool.c: stdin and stdout must be binary, or MSVC translates CRLF. */
#include <fcntl.h>
#include <io.h>
#include <stdio.h>
#define main bc7tool_main
#include "../tools/bc7tool.c"
#undef main

int main(int argc, char **argv) {
  _setmode(_fileno(stdin), _O_BINARY);
  _setmode(_fileno(stdout), _O_BINARY);
  return bc7tool_main(argc, argv);
}
