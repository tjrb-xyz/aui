// SPDX-License-Identifier: MIT
#pragma once

#include "PageSound.h"
#include "Server.h"
#include "Sound.h"

#include <juce_audio_processors/juce_audio_processors.h>

namespace audio_shell
{

/** What the open window does for the processor. */
class Window
{
public:
    virtual ~Window() = default;
    virtual void tell (const juce::var& message) = 0;
    virtual void drag (const juce::StringArray& files) = 0;
};

/** The plugin, and the standalone app: the app's own sound, what its page plays, and what the project
    keeps. */
class Processor final : public juce::AudioProcessor,
                        public Host,
                        private juce::ChangeListener
{
public:
    Processor();
    ~Processor() override;

    void prepareToPlay (double sampleRate, int samplesPerBlock) override;
    void releaseResources() override;
    bool isBusesLayoutSupported (const BusesLayout&) const override;
    void processBlock (juce::AudioBuffer<float>&, juce::MidiBuffer&) override;
    using AudioProcessor::processBlock;

    juce::AudioProcessorEditor* createEditor() override;
    bool hasEditor() const override { return true; }
    const juce::String getName() const override { return APP_NAME; }
    bool acceptsMidi() const override { return (bool) APP_IS_INSTRUMENT; }
    bool producesMidi() const override { return false; }
    double getTailLengthSeconds() const override { return 0.0; }
    int getNumPrograms() override { return 1; }
    int getCurrentProgram() override { return 0; }
    void setCurrentProgram (int) override {}
    const juce::String getProgramName (int) override { return {}; }
    void changeProgramName (int, const juce::String&) override {}
    void getStateInformation (juce::MemoryBlock&) override;
    void setStateInformation (const void*, int) override;
    void updateTrackProperties (const TrackProperties&) override;

    // Host
    Address getServer() const override;
    juce::AudioProcessorValueTreeState& getParameters() noexcept override { return parameters; }
    juce::String getTrackName() const override;
    juce::String getHostName() const override;
    void tellPage (const juce::var& body) override;
    void changed() override;
    void drag (const juce::StringArray& files) override;

    /** What the page said. Message thread. */
    void hear (const juce::var& message);
    void setWindow (Window*);
    Server& getAppServer() noexcept { return *server; }
    Transport getTransport() const noexcept;

    /** The window's size, which the project keeps. Message thread. */
    juce::Point<int> size { APP_WINDOW_WIDTH, APP_WINDOW_HEIGHT };

private:
    static BusesProperties buses();
    void changeListenerCallback (juce::ChangeBroadcaster*) override;

    juce::SharedResourcePointer<Server> server;
    juce::AudioProcessorValueTreeState parameters;
    PageSound pageSound;
    std::unique_ptr<Sound> sound; // after what it uses
    Window* window = nullptr;
    juce::String lastBase;

    mutable juce::CriticalSection nameLock;
    juce::String trackName;

    std::atomic<double> bpm { 0.0 }, beat { 0.0 };
    std::atomic<int> beatsPerBar { 0 };
    std::atomic<bool> playing { false };

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (Processor)
};

} // namespace audio_shell
