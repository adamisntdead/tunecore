//! One serialized handle per client. See include/tunecore.h for pointer lifetimes.
use crate::*;
#[derive(Default)]
pub struct Handle {
    engine: Engine,
    input: Vec<u8>,
    output: Vec<u8>,
}
#[no_mangle]
pub extern "C" fn tc_new() -> *mut Handle {
    Box::into_raw(Box::default())
}
/// # Safety
/// h must be null or a live, exclusively owned tc_new handle. Call once.
#[no_mangle]
pub unsafe extern "C" fn tc_free(h: *mut Handle) {
    if !h.is_null() {
        drop(Box::from_raw(h))
    }
}
/// # Safety
/// Pass an exclusive live handle and finish writing before tc_run.
#[no_mangle]
pub unsafe extern "C" fn tc_input(h: *mut Handle, len: u32) -> *mut u8 {
    let Some(h) = h.as_mut() else {
        return std::ptr::null_mut();
    };
    if len == 0 || len > 96 * 1024 * 1024 {
        return std::ptr::null_mut();
    }
    h.input.resize(len as usize, 0);
    h.input.as_mut_ptr()
}
/// # Safety
/// h owns the completed request. Do not retain any borrowed pointers.
#[no_mangle]
pub unsafe extern "C" fn tc_run(h: *mut Handle, header: u32) -> i32 {
    let Some(h) = h.as_mut() else { return -1 };
    let input = std::mem::take(&mut h.input);
    let r = input
        .split_at_checked(header as usize)
        .ok_or("length")
        .and_then(|(a, b)| {
            let req = serde_json::from_slice(a).map_err(|_| "json")?;
            h.engine.call(&req, b)
        });
    let (code, bytes) = match r {
        Ok(Response::Bytes(b)) => (1, b),
        Ok(Response::Json(v)) => (0, json!({"api":1,"result":v}).to_string().into_bytes()),
        Err(e) => (-1, json!({"api":1,"error":e}).to_string().into_bytes()),
    };
    h.output = bytes;
    code
}
/// # Safety
/// Borrow only from a live handle until the next call or destruction.
#[no_mangle]
pub unsafe extern "C" fn tc_output(h: *const Handle) -> *const u8 {
    h.as_ref().map_or(std::ptr::null(), |h| h.output.as_ptr())
}
/// # Safety
/// h must be null or a live handle without concurrent mutation.
#[no_mangle]
pub unsafe extern "C" fn tc_len(h: *const Handle) -> u32 {
    h.as_ref().map_or(0, |h| h.output.len() as u32)
}
