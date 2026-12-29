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

    /** Asks for another server. */
    void chooseServer();

private:
    void changeListenerCallback (juce::ChangeBroadcaster*) override;
    void timerCallback() override;
    void show();
    void hear (const juce::var& message);
    void hearWaiting (const juce::var& message);
    void sayServer (const juce::String& problem = {});
    void sayContext();
    void save (const juce::String& name, const juce::String& base64);

    Processor& ours; // as itself: the base class has it as any AudioProcessor
    Server& server;
    std::unique_ptr<Page> page;
    juce::String shown; ///< the server and the round the page is of; "" for the waiting page
    bool ready = false; ///< the page listens
    bool choosing = false; ///< a person picks another server
    std::unique_ptr<juce::FileChooser> chooser;
    juce::String lastContext;
    juce::uint32 lastBeatAt = 0;

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (Editor)
};

} // namespace audio_shell
