# SPDX-License-Identifier: MIT
# The sound vocabulary the mazika apps share: the parts of a synth sound, its settings and their
# units. An app maps its own parameter ids onto these ids (la7za: PARAMS in
# crates/la7za-audio/src/patch.rs), so a setting has one name in every UI, API and SDK.
# A setting's value is its long name (the accessible name); .short is its label on a knob.
# Values reach a unit already rounded: the code rounds, the catalog only words them.

## Groups

sound-oscillators = Oscillators
sound-filter = Filter
sound-filter-envelope = Filter envelope
sound-amp-envelope = Amp envelope
sound-pitch = Pitch
sound-vibrato = Vibrato

## Waveforms and filter kinds

wave-sine = Sine
wave-triangle = Triangle
wave-saw = Saw
wave-square = Square

filter-lowpass = Low-pass
filter-highpass = High-pass
filter-bandpass = Band-pass

## Settings

# { $wave } is a waveform's name (wave-*).
sound-osc-level = { $wave } level
    .short = { $wave }
sound-osc-octave = { $wave } octave
    .short = Oct
sound-osc-detune = { $wave } detune
    .short = Detune
sound-noise = Noise level
    .short = Noise
sound-filter-kind = Filter type
    .short = Type
sound-frequency = Filter frequency
    .short = Freq
sound-resonance = Filter resonance
    .short = Res
sound-filter-amount = Filter envelope amount
    .short = Env
sound-filter-attack = Filter envelope attack
    .short = Attack
sound-filter-decay = Filter envelope decay
    .short = Decay
sound-filter-sustain = Filter envelope sustain
    .short = Sustain
sound-filter-release = Filter envelope release
    .short = Release
sound-amp-attack = Amp attack
    .short = Attack
sound-amp-decay = Amp decay
    .short = Decay
sound-amp-sustain = Amp sustain
    .short = Sustain
sound-amp-release = Amp release
    .short = Release
sound-pitch-start = Pitch envelope start
    .short = Start
sound-pitch-time = Pitch envelope time
    .short = Settle
sound-vibrato-rate = Vibrato rate
    .short = Rate
sound-vibrato-depth = Vibrato depth
    .short = Depth
sound-hold = Hold time
    .short = Hold

## Comparing two sounds

# How one setting of another sound differs from this one. { $setting } is the setting's long
# name in the value and its .short name in .short; the arrow is a shape, so the state is not
# colour alone.
compare-higher = { $setting }: higher
    .short = { $setting } ▲
compare-lower = { $setting }: lower
    .short = { $setting } ▼
# A setting with no order, such as the filter type: { $value } is the other sound's.
compare-other = { $setting }: { $value }
    .short = { $value }
# How alike two sounds are; { $percent } is a whole number from 0 to 100.
compare-similarity = { $percent }% similar

## Units: { $value } arrives rounded

unit-hz = { $value } Hz
unit-khz = { NUMBER($value, minimumFractionDigits: 1) } kHz
unit-ms = { $value } ms
unit-s = { NUMBER($value, minimumFractionDigits: 2) } s
unit-percent = { $value }%
unit-q = Q { NUMBER($value, minimumFractionDigits: 2) }
unit-octaves = { NUMBER($value, minimumFractionDigits: 1) } oct
unit-semitones = { NUMBER($value, minimumFractionDigits: 1) } st
unit-cents = { $value } ct
unit-rate = { NUMBER($value, minimumFractionDigits: 1) } Hz
unit-off = off
