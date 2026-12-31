// SPDX-License-Identifier: MIT
#include "Sound.h"

// For an app with no sound of its own: an effect passes its track through, an instrument is silent, and
// both carry what the page plays.
std::unique_ptr<audio_shell::Sound> audio_shell::makeSound (Host&) { return nullptr; }
void audio_shell::addParameters (juce::AudioProcessorValueTreeState::ParameterLayout&) {}
