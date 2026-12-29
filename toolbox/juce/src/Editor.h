// SPDX-License-Identifier: MIT
#pragma once

#include "Page.h"
#include "Processor.h"

namespace audio_shell
{

/** The window: the app's page, or the waiting page while its server doesn't answer. */
class Editor final : public juce::AudioProcessorEditor,
                     public Window,
                     private juce::ChangeListener,
                     private juce::Timer
{
public:
    explicit Editor (Processor&);
    ~Editor() override;

    void paint (juce::Graphics&) override;
    void resized() override;

    void tell (const juce::var& message) override;
    void drag (const juce::StringArray& files) override;

private:
    void changeListenerCallback (juce::ChangeBroadcaster*) override;
    void timerCallback() override;
    void show();
    void hear (const juce::var& message);
    void hearWaiting (const juce::var& message);
    void sayServer (const juce::String& problem = {});
    void sayContext();

    Processor& processor;
    Server& server;
    std::unique_ptr<Page> page;
    juce::String shown; ///< the server and the round the page is of; "" for the waiting page
    bool ready = false; ///< the page listens
    juce::String lastContext;
    juce::uint32 lastBeatAt = 0;

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (Editor)
};

} // namespace audio_shell
