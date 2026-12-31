// SPDX-License-Identifier: MIT
// The example's own sound: one sine wave, from the track's MIDI or from the page's button.
#include <Sound.h>

#include <atomic>
#include <cmath>

namespace
{

class Beep final : public audio_shell::Sound, private juce::AsyncUpdater
{
public:
    explicit Beep (audio_shell::Host& h) : host (h), level (h.getParameters().getRawParameterValue ("level")) {}
    ~Beep() override { cancelPendingUpdate(); }

    void prepare (double sampleRate, int) override
    {
        rate = sampleRate;
        gain = 0.0;
        note = -1;
    }

    void process (juce::AudioBuffer<float>& audio, juce::MidiBuffer& midi, const audio_shell::Transport&) noexcept override
    {
        if (const auto wanted = fromTheirHand.exchange (-1); wanted >= 0)
            start (wanted, (int) (rate / 4));
        int done = 0;
        for (const auto event : midi)
        {
            const auto m = event.getMessage();
            render (audio, done, event.samplePosition);
            done = event.samplePosition;
            if (m.isNoteOn())
                start (m.getNoteNumber(), std::numeric_limits<int>::max());
            else if (m.isNoteOff() && m.getNoteNumber() == note)
                left = 0;
        }
        render (audio, done, audio.getNumSamples());
    }

    juce::ValueTree save() override { return juce::ValueTree ("beep").setProperty ("notes", notes.load(), nullptr); }
    void restore (const juce::ValueTree& v) override
    {
        notes = (int) v["notes"];
        triggerAsyncUpdate();
    }
    void fromPage (const juce::var& m) override { fromTheirHand = juce::jlimit (0, 127, (int) m["play"]); }
    void pageOpened() override { handleAsyncUpdate(); }

private:
    void start (int which, int length) noexcept
    {
        note = which;
        left = length;
        step = juce::MathConstants<double>::twoPi * juce::MidiMessage::getMidiNoteInHertz (which) / rate;
        ++notes;
        triggerAsyncUpdate(); // JUCE posts one message; a sound that plays many notes would use a timer
    }

    void render (juce::AudioBuffer<float>& audio, int from, int to) noexcept
    {
        for (int i = from; i < to; ++i)
        {
            gain += ((left > 0 ? 1.0 : 0.0) - gain) * 0.002;
            left = juce::jmax (0, left - 1);
            const auto v = (float) (std::sin (phase) * gain) * 0.3f * level->load();
            phase = std::fmod (phase + step, juce::MathConstants<double>::twoPi);
            for (int ch = 0; ch < audio.getNumChannels(); ++ch)
                audio.addSample (ch, i, v);
        }
    }

    void handleAsyncUpdate() override
    {
        auto* o = new juce::DynamicObject();
        o->setProperty ("notes", notes.load());
        host.tellPage (juce::var (o));
    }

    audio_shell::Host& host;
    std::atomic<float>* level;
    std::atomic<int> fromTheirHand { -1 }, notes { 0 };
    double rate = 48000.0, phase = 0.0, step = 0.0, gain = 0.0;
    int note = -1, left = 0;
};

} // namespace

std::unique_ptr<audio_shell::Sound> audio_shell::makeSound (Host& host) { return std::make_unique<Beep> (host); }

void audio_shell::addParameters (juce::AudioProcessorValueTreeState::ParameterLayout& layout)
{
    layout.add (std::make_unique<juce::AudioParameterFloat> (juce::ParameterID { "level", 1 }, "Level", 0.0f, 1.0f, 0.8f));
}
