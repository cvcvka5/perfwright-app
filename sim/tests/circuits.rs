use perfsim::Sim;

fn run(net: &str, seconds: f64, dt: f64) -> Sim {
    let mut s = Sim::load(net).unwrap();
    s.step((seconds / dt).round() as usize, dt).unwrap();
    s
}

fn near(a: f64, b: f64, tol: f64) {
    assert!((a - b).abs() <= tol, "got {a}, want {b} +- {tol}");
}

/// Rising edges per second of one node over `seconds`, after a warm-up.
fn frequency(net: &str, node: usize, dt: f64, seconds: f64) -> f64 {
    let mut s = Sim::load(net).unwrap();
    s.step((1.0 / dt) as usize, dt).unwrap();
    let (mut high, mut edges) = (s.v[node] > 2.0, Vec::new());
    for _ in 0..(seconds / dt) as usize {
        s.step(1, dt).unwrap();
        let now = s.v[node] > 2.0;
        if now && !high { edges.push(s.time); }
        high = now;
    }
    assert!(edges.len() > 2, "did not oscillate");
    (edges.len() - 1) as f64 / (edges[edges.len() - 1] - edges[0])
}

#[test]
fn divider() {
    let s = run("V 1 0 9\nR 1 2 2000\nR 2 0 1000", 1e-3, 1e-4);
    near(s.v[2], 3.0, 1e-4);
    near(s.i[1], 0.003, 1e-6);
}

#[test]
fn rc_charges_to_63_percent_in_one_time_constant() {
    let s = run("V 1 0 5\nR 1 2 10000\nC 2 0 0.0001", 1.0, 1e-4);
    near(s.v[2], 5.0 * 0.632, 0.02);
}

#[test]
fn inductor_current_ramps() {
    let s = run("V 1 0 5\nR 1 2 100\nL 2 0 1", 0.01, 1e-5);
    near(s.i[2], 0.05 * 0.632, 0.001);
}

#[test]
fn led_with_resistor() {
    // red LED, 2 V, 330 ohm from 5 V: about 9 mA
    let s = run("V 1 0 5\nR 1 2 330\nD 2 0 2.0", 1e-3, 1e-4);
    near(s.i[2], 0.009, 0.0012);
    near(s.v[2], 2.0, 0.1);
}

#[test]
fn npn_switches_a_load_on_and_off() {
    let on = run("V 1 0 5\nR 1 2 1000\nQ 2 3 0 1\nR 1 3 10000", 1e-3, 1e-4);
    assert!(on.v[2] < 0.4, "saturated collector, got {}", on.v[2]);
    let off = run("V 1 0 5\nR 1 2 1000\nQ 2 3 0 1\nR 3 0 10000", 1e-3, 1e-4);
    near(off.v[2], 5.0, 0.01);
}

#[test]
fn pnp_high_side() {
    let s = run("V 1 0 5\nQ 2 3 1 -1\nR 2 0 1000\nR 3 0 10000", 1e-3, 1e-4);
    assert!(s.v[2] > 4.5, "got {}", s.v[2]);
}

#[test]
fn mosfets_both_polarities() {
    let n = run("V 1 0 5\nR 1 2 1000\nM 2 1 0 1 2", 1e-3, 1e-4);
    assert!(n.v[2] < 0.1, "got {}", n.v[2]);
    let p = run("V 1 0 5\nM 2 0 1 -1 2\nR 2 0 1000", 1e-3, 1e-4);
    assert!(p.v[2] > 4.9, "got {}", p.v[2]);
}

#[test]
fn switch_can_be_toggled() {
    let mut s = Sim::load("V 1 0 5\nS 1 2 0\nR 2 0 1000").unwrap();
    s.step(10, 1e-4).unwrap();
    near(s.v[2], 0.0, 0.01);
    s.set_switch(1, true);
    s.step(10, 1e-4).unwrap();
    near(s.v[2], 5.0, 0.01);
}

#[test]
fn op_amp_follower_and_gain() {
    let f = run("V 1 0 9\nV 2 0 3\nA 3 2 3 0 1 0\nR 3 0 10000", 1e-3, 1e-4);
    near(f.v[3], 3.0, 0.01);
    let g = run("V 1 0 9\nV 2 0 1\nA 3 2 4 0 1 0\nR 3 4 20000\nR 4 0 10000", 1e-3, 1e-4);
    near(g.v[3], 3.0, 0.02);
}

#[test]
fn comparator_open_drain() {
    let low = run("V 1 0 5\nV 2 0 1\nV 3 0 2\nA 4 2 3 0 1 1\nR 1 4 10000", 1e-3, 1e-4);
    assert!(low.v[4] < 0.1);
    let high = run("V 1 0 5\nV 2 0 3\nV 3 0 2\nA 4 2 3 0 1 1\nR 1 4 10000", 1e-3, 1e-4);
    near(high.v[4], 5.0, 0.01);
}

#[test]
fn ne555_astable_matches_the_formula() {
    // nodes: 1 vcc, 2 dis, 3 thr/trig, 4 ctrl, 5 out
    let net = "V 1 0 9\nT 0 3 5 1 4 3 2 1\nR 1 2 1000\nR 2 3 33000\nC 3 0 0.00001\nC 4 0 0.00000001\nR 5 0 1000";
    let f = frequency(net, 5, 1e-4, 3.0);
    near(f, 1.44 / ((1000.0 + 2.0 * 33000.0) * 10e-6), 0.1);
}

#[test]
fn schmitt_inverter_oscillates() {
    let net = "V 1 0 5\nG snot 1 0 2 3\nR 2 3 100000\nC 3 0 0.000001";
    let f = frequency(net, 2, 1e-4, 2.0);
    assert!(f > 5.0 && f < 40.0, "got {f}");
}

#[test]
fn gates_follow_their_truth_table() {
    for (op, table) in [("and", [0, 0, 0, 1]), ("nand", [1, 1, 1, 0]), ("or", [0, 1, 1, 1]), ("nor", [1, 0, 0, 0]), ("xor", [0, 1, 1, 0])] {
        for (k, want) in table.iter().enumerate() {
            let net = format!("V 1 0 5\nV 2 0 {}\nV 3 0 {}\nG {op} 1 0 4 2 3\nR 4 0 10000", (k >> 1) * 5, (k & 1) * 5);
            let s = run(&net, 1e-3, 1e-4);
            assert_eq!((s.v[4] > 2.5) as i32, *want, "{op} inputs {k:02b}");
        }
    }
}

#[test]
fn counter_and_shift_register_step_on_clock_edges() {
    // switch 1 is the clock: nodes 1 vcc, 2 clk, 3..12 q0..q9, 13 carry
    let net = "V 1 0 5\nS 1 2 0\nR 2 0 10000\nJ 1 0 2 0 0 13 3 4 5 6 7 8 9 10 11 12";
    let mut s = Sim::load(net).unwrap();
    for _ in 0..3 {
        s.set_switch(1, true);
        s.step(5, 1e-4).unwrap();
        s.set_switch(1, false);
        s.step(5, 1e-4).unwrap();
    }
    assert!(s.v[6] > 4.0, "q3 should be high");
    assert!(s.v[3] < 1.0);

    // 74HC595 with SER high and both clocks tied: outputs fill one behind the shift register
    let net = "V 1 0 5\nS 1 2 0\nR 2 0 10000\nH 1 0 1 2 2 0 1 3 4 5 6 7 8 9 10 11";
    let mut s = Sim::load(net).unwrap();
    for _ in 0..3 {
        s.set_switch(1, true);
        s.step(5, 1e-4).unwrap();
        s.set_switch(1, false);
        s.step(5, 1e-4).unwrap();
    }
    assert!(s.v[3] > 4.0 && s.v[4] > 4.0 && s.v[5] < 1.0, "{:?}", &s.v[3..6]);
}

#[test]
fn bad_input_is_an_error_not_a_crash() {
    for net in ["X 1 2", "R 1 2", "R 1 2 0", "R 1 2 nan", "G foo 1 0 2 3", "R 99999 0 1"] {
        assert!(Sim::load(net).is_err(), "{net} should be rejected");
    }
    let mut s = Sim::load("V 1 0 5\nV 1 0 3").unwrap();
    assert!(s.step(1, 1e-4).is_err());
}

#[test]
fn op_amp_with_positive_feedback_is_a_schmitt_trigger() {
    // inverting Schmitt: + input is a third of the output (20k over 10k), - input is switched 0 / 8 V
    let mut s = Sim::load("V 1 0 9\nV 2 0 8\nS 2 3 0\nR 3 0 10000\nA 4 5 3 0 1 0\nR 4 5 20000\nR 5 0 10000").unwrap();
    s.step(10, 1e-4).unwrap();
    assert!(s.v[4] > 7.0, "starts high, got {}", s.v[4]);
    s.set_switch(2, true);
    s.step(10, 1e-4).unwrap();
    assert!(s.v[4] < 0.2, "flips low, got {}", s.v[4]);
    s.set_switch(2, false);
    s.step(10, 1e-4).unwrap();
    assert!(s.v[4] > 7.0, "flips back, got {}", s.v[4]);
}

#[test]
fn relay_pulls_in_and_holds() {
    // coil between 1 and ground, contacts: common at 5 V, NO on 3, NC on 4
    let net = |coil: f64| format!("V 1 0 {coil}\nV 2 0 5\nY 1 0 2 3 4 70 3.75 0.5\nR 3 0 1000\nR 4 0 1000");
    let off = run(&net(3.5), 1e-3, 1e-4);
    near(off.v[3], 0.0, 0.01);
    near(off.v[4], 5.0, 0.01);
    let on = run(&net(5.0), 1e-3, 1e-4);
    near(on.v[3], 5.0, 0.01);
    near(on.v[4], 0.0, 0.01);
    near(on.i[2], 5.0 / 70.0, 1e-6);
    // once in, it stays until the voltage is far lower: a capacitor of 100 uF keeps it for about 14 ms
    let mut s = Sim::load("V 1 0 5\nS 1 2 1\nC 2 0 0.0001\nY 2 0 3 4 5 70 3.75 0.5\nV 3 0 5\nR 4 0 1000").unwrap();
    s.step(100, 1e-4).unwrap();
    s.set_switch(1, false);
    s.step(100, 1e-4).unwrap();
    near(s.v[4], 5.0, 0.01);
    s.step(100, 1e-4).unwrap();
    near(s.v[4], 0.0, 0.01);
}

#[test]
fn pin_with_a_level_from_the_start() {
    let s = run("P 1 0 2.5 100\nR 1 0 100", 1e-3, 1e-4);
    near(s.v[1], 1.25, 1e-6);
}

#[test]
fn a_regulator_needs_more_than_it_gives() {
    // 7805: 2 V of headroom, 2.4 A at most; 100 ohm load
    let out = |input: f64, load: f64| {
        let s = run(&format!("V 1 0 {input}\nU 1 2 5 0 2 2.4\nR 2 0 {load}"), 1e-3, 1e-4);
        (s.v[2], s.i[0], s.i[1])
    };
    let (v, taken, given) = out(9.0, 100.0);
    near(v, 5.0, 0.01);
    near(given, 0.05, 1e-3);
    near(taken, -0.05, 1e-3); // the input carries the same current
    near(out(6.0, 100.0).0, 4.0, 0.01);
    near(out(1.0, 100.0).0, 0.0, 1e-3);
    near(out(9.0, 1.0).0, 2.4, 0.01); // the limit
    // a voltage at the output does not go back
    let s = run("V 1 0 0\nU 1 2 5 0 2 1\nV 3 0 5\nR 3 2 100", 1e-3, 1e-4);
    near(s.v[2], 5.0, 0.01);
}

#[test]
fn a_negative_and_an_adjustable_regulator() {
    let s = run("V 1 0 -9\nU 1 2 -5 0 1.1 2.2\nR 2 0 100", 1e-3, 1e-4);
    near(s.v[2], -5.0, 0.01);
    near(s.i[0], 0.05, 1e-3);
    // LM317 with 240 and 720 ohm: four times 1.25 V
    let s = run("V 1 0 12\nU 1 2 1.25 3 2 2.2\nR 2 3 240\nR 3 0 720", 1e-3, 1e-4);
    near(s.v[2], 5.0, 0.03);
}

#[test]
fn an_adjustable_regulator_starts_into_a_capacitor() {
    let s = run("V 1 0 12\nU 1 2 1.25 3 2 2.2\nR 2 3 220\nC 2 0 0.00001\nR 3 0 1100", 0.01, 1e-4);
    near(s.v[2], 7.5, 0.03);
}

#[test]
fn a_regulator_feeds_a_555_and_diodes() {
    let s = run("V 1 0 9\nD 1 2 0.7\nU 2 3 5 0 2 2.4\nD 3 2 0.7\nC 3 0 0.0001\nR 3 4 330\nD 4 0 2\nQ 3 5 6 1\nR 3 5 10000\nR 6 0 100", 0.02, 1e-4);
    near(s.v[3], 5.0, 0.02);
}

/// A solder blob can put an LED straight across the supply. The real one burns; the fault finder still needs its voltages.
#[test]
fn a_diode_straight_across_the_supply_still_settles() {
    for volts in ["2", "1.8"] {
        let s = run(&format!("V 1 0 5\nR 1 2 470\nD 1 0 {volts}"), 2e-3, 1e-3);
        near(s.v[1], 5.0, 1e-6);
    }
}
