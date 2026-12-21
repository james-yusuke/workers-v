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

// Link the rewind buffer only when the V program actually uses an async operation.
HOST(call) int wv_suspend(unsigned int *, unsigned char *, int, unsigned char *, int,
                          unsigned char *, int, unsigned char *, int, unsigned char *, int);
static inline int wv_call(unsigned char *op, int ol, unsigned char *binding, int bl,
                          unsigned char *key, int kl, unsigned char *data, int dl,
                          unsigned char *meta, int ml) {
    static unsigned int stack[2 + 16384];
    stack[0] = (unsigned int)(stack + 2);
    stack[1] = (unsigned int)(stack + 2 + 16384);
    return wv_suspend(stack, op, ol, binding, bl, key, kl, data, dl, meta, ml);
}
HOST(event) int wv_event(unsigned char *, int);
HOST(fail) void wv_fail(unsigned char *, int);
HOST(reply) void wv_reply(int, int, unsigned char *, int);
