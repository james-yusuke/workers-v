#include <stdlib.h>
// The V entry point probes VEXE. No process environment exists inside a Worker.
static inline char *wv_getenv(const char *key) { return NULL; }
static inline int wv_setenv(const char *key, const char *value, int replace) { return -1; }
#define getenv wv_getenv
#define setenv wv_setenv
#define HOST(name) __attribute__((import_module("workers"), import_name(#name)))
HOST(read) int wv_read(unsigned char *, int, int, unsigned char *);
HOST(respond) void wv_respond(int, unsigned char *, int);
HOST(header) void wv_header(int, unsigned char *, int, unsigned char *, int);
