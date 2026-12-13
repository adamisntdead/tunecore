#ifndef TUNECORE_H
#define TUNECORE_H
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif
/* Exclusive ownership. Do not share one handle across concurrent calls.
   tc_input reserves total bytes for UTF8 command followed by binary payload.
   Copy tc_len bytes from tc_output before the next operation. Never free
   returned buffers. tc_run returns -1 JSON error, 0 JSON or 1 raw bytes. */
typedef struct TcHandle TcHandle;
TcHandle *tc_new(void);
void tc_free(TcHandle *);
uint8_t *tc_input(TcHandle *,uint32_t total);
int32_t tc_run(TcHandle *,uint32_t header_bytes);
const uint8_t *tc_output(const TcHandle *);
uint32_t tc_len(const TcHandle *);
#ifdef __cplusplus
}
#endif
#endif
