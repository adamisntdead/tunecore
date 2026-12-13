#include <jni.h>
#include "tunecore.h"

JNIEXPORT jlong JNICALL Java_org_tunecore_TuneCore_create(JNIEnv *env, jclass cls) {
    return (jlong)(intptr_t)tc_new();
}
JNIEXPORT void JNICALL Java_org_tunecore_TuneCore_release(JNIEnv *env, jclass cls, jlong id) {
    tc_free((TcHandle *)(intptr_t)id);
}
JNIEXPORT jbyteArray JNICALL Java_org_tunecore_TuneCore_run(JNIEnv *env,jclass cls,jlong id,jbyteArray header,jbyteArray body) {
    TcHandle *h = (TcHandle *)(intptr_t)id;
    jsize n = (*env)->GetArrayLength(env, header);
    jsize m = body ? (*env)->GetArrayLength(env, body) : 0;
    jbyte *buf = (jbyte *)tc_input(h,(uint32_t)n+(uint32_t)m);
    if (!buf) {
        (*env)->ThrowNew(env,(*env)->FindClass(env,"java/lang/IllegalArgumentException"),"input size");
        return NULL;
    }
    (*env)->GetByteArrayRegion(env,header,0,n,buf);
    if ((*env)->ExceptionCheck(env)) return NULL;
    if (m) (*env)->GetByteArrayRegion(env,body,0,m,buf+n);
    if ((*env)->ExceptionCheck(env)) return NULL;
    if (tc_run(h,n)<0) {
        char err[128]={0};
        size_t len=tc_len(h);
        if(len<sizeof(err)) __builtin_memcpy(err,tc_output(h),len);
        (*env)->ThrowNew(env,(*env)->FindClass(env,"java/lang/IllegalArgumentException"),err);
        return NULL;
    }
    jbyteArray out=(*env)->NewByteArray(env,tc_len(h));
    if (out) (*env)->SetByteArrayRegion(env,out,0,tc_len(h),(const jbyte *)tc_output(h));
    return out;
}
