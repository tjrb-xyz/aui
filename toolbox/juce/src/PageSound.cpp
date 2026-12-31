// SPDX-License-Identifier: MIT
#include "PageSound.h"

namespace audio_shell
{

void PageSound::prepare (double sampleRate)
{
    fifo.reset();
    running = false;
    rate.store (sampleRate);
    ahead.store (juce::jlimit (1024, size / 2, juce::roundToInt (sampleRate * 0.09)));
}

void PageSound::push (const juce::String& base64, double itsRate)
{
    const auto hostRate = rate.load();
    if (hostRate <= 0.0 || itsRate < 8000.0 || itsRate > 384000.0 || base64.length() > 1 << 18)
        return;
    juce::MemoryOutputStream bytes;
    if (! juce::Base64::convertFromBase64 (bytes, base64))
        return;
    const auto frames = (int) (bytes.getDataSize() / 4);
    if (frames == 0)
        return;

    const auto* in = static_cast<const char*> (bytes.getData());
    piece.setSize (2, frames, false, false, true);
    for (int ch = 0; ch < 2; ++ch)
        for (int i = 0; i < frames; ++i)
            piece.setSample (ch, i, (float) (juce::int16) juce::ByteOrder::littleEndianShort (in + 4 * i + 2 * ch) / 32768.0f);

    const auto ratio = itsRate / hostRate;
    const auto count = juce::jmax (1, (int) std::floor (frames / ratio));
    const auto* source = &piece;
    if (! juce::approximatelyEqual (ratio, 1.0))
    {
        moved.setSize (2, count, false, false, true);
        left.process (ratio, piece.getReadPointer (0), moved.getWritePointer (0), count, frames, 0);
        right.process (ratio, piece.getReadPointer (1), moved.getWritePointer (1), count, frames, 0);
        source = &moved;
    }

    // Full means that nothing takes it out: the host has stopped its audio. What is new is dropped.
    const auto scope = fifo.write (juce::jmin (count, fifo.getFreeSpace()));
    for (int ch = 0; ch < 2; ++ch)
    {
        if (scope.blockSize1 > 0)
            ring.copyFrom (ch, scope.startIndex1, *source, ch, 0, scope.blockSize1);
        if (scope.blockSize2 > 0)
            ring.copyFrom (ch, scope.startIndex2, *source, ch, scope.blockSize1, scope.blockSize2);
    }
}

void PageSound::addTo (juce::AudioBuffer<float>& out) noexcept
{
    const auto ready = fifo.getNumReady();
    if (! running && ready < ahead.load (std::memory_order_relaxed))
        return;
    running = ready > 0;
    const auto scope = fifo.read (juce::jmin (ready, out.getNumSamples()));
    for (int ch = 0; ch < juce::jmin (2, out.getNumChannels()); ++ch)
    {
        // A mono track hears both sides.
        const auto sides = out.getNumChannels() == 1 ? 2 : 1;
        for (int side = 0; side < sides; ++side)
        {
            const auto from = sides == 2 ? side : ch;
            if (scope.blockSize1 > 0)
                out.addFrom (ch, 0, ring, from, scope.startIndex1, scope.blockSize1, 1.0f / (float) sides);
            if (scope.blockSize2 > 0)
                out.addFrom (ch, scope.blockSize1, ring, from, scope.startIndex2, scope.blockSize2, 1.0f / (float) sides);
        }
    }
}

} // namespace audio_shell
