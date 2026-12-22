//! C interface used by the page. One simulator per module instance.
use crate::Sim;
use std::cell::RefCell;

thread_local! {
    static SIM: RefCell<Sim> = RefCell::new(Sim::default());
    static TEXT: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
}

fn report(result: Result<(), String>) -> i32 {
    match result {
        Ok(()) => 0,
        Err(message) => {
            let n = message.len() as i32;
            TEXT.with(|t| *t.borrow_mut() = message.into_bytes());
            n
        }
    }
}

/// Returns a buffer of `len` bytes for the caller to fill with the netlist.
#[no_mangle]
pub extern "C" fn sim_buffer(len: usize) -> *mut u8 {
    TEXT.with(|t| {
        let mut t = t.borrow_mut();
        t.clear();
        t.resize(len, 0);
        t.as_mut_ptr()
    })
}

/// 0 on success, otherwise the length of the error message left in the text buffer.
#[no_mangle]
pub extern "C" fn sim_load() -> i32 {
    let text = TEXT.with(|t| String::from_utf8_lossy(&t.borrow()).into_owned());
    report(Sim::load(&text).map(|s| SIM.with(|old| *old.borrow_mut() = s)))
}

#[no_mangle]
pub extern "C" fn sim_text() -> *const u8 {
    TEXT.with(|t| t.borrow().as_ptr())
}

#[no_mangle]
pub extern "C" fn sim_step(steps: usize, dt: f64) -> i32 {
    report(SIM.with(|s| s.borrow_mut().step(steps, dt)))
}

#[no_mangle]
pub extern "C" fn sim_switch(element: usize, closed: i32) {
    SIM.with(|s| s.borrow_mut().set_switch(element, closed != 0));
}

#[no_mangle]
pub extern "C" fn sim_pin(element: usize, volts: f64, ohms: f64) {
    SIM.with(|s| s.borrow_mut().set_pin(element, volts, ohms));
}

#[no_mangle]
pub extern "C" fn sim_set(element: usize, ohms: f64) {
    SIM.with(|s| s.borrow_mut().set_resistance(element, ohms));
}

#[no_mangle]
pub extern "C" fn sim_voltages() -> *const f64 {
    SIM.with(|s| s.borrow().v.as_ptr())
}

#[no_mangle]
pub extern "C" fn sim_currents() -> *const f64 {
    SIM.with(|s| s.borrow().i.as_ptr())
}

#[no_mangle]
pub extern "C" fn sim_time() -> f64 {
    SIM.with(|s| s.borrow().time)
}
