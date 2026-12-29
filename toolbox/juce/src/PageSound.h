// SPDX-License-Identifier: MIT
#pragma once

#include <juce_audio_basics/juce_audio_basics.h>

#include <atomic>

namespace audio_shell
{

/** What the page plays, on its way to the track. The page sends it in pieces, from the message thread;
    the audio thread takes it out. It runs a tenth of a second behind, for hearing a sound before using
    it. What has to be in time is the app's own Sound. */
class PageSound
{
public:
    /** With the audio stopped. */
    void prepare (double sampleRate);

    /** Stereo, 16-bit, little-endian, in base64. Message thread. */
    void push (const juce::String& base64, double itsRate);

    /** Adds to `out`. Audio thread. */
    void addTo (juce::AudioBuffer<float>& out) noexcept;

private:
    static constexpr int size = 1 << 16;

    juce::AbstractFifo fifo { size };
    juce::AudioBuffer<float> ring { 2, size };
    std::atomic<double> rate { 0.0 };
    std::atomic<int> ahead { 4096 }; ///< frames to hold before playing, so that a late piece is no gap
    bool running = false;            ///< audio thread

    // Message thread.
    juce::LagrangeInterpolator left, right;
    juce::AudioBuffer<float> piece, moved;
};

} // namespace audio_shell
