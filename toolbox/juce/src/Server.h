// SPDX-License-Identifier: MIT
#pragma once

#include <juce_data_structures/juce_data_structures.h>
#include <juce_events/juce_events.h>

#include <memory>

namespace audio_shell
{

/** The app's server, as a window sees it: the one that already answers, or one started here. Every
    instance in a process shares this.

    A server is a process of its own, and one serves audio-shell, the app and every plugin. Whoever
    started it stops it, and whoever still needs it then starts it again. A plugin starts one only while
    its window is open, so a DAW that looks through its plugins starts nothing. */
class Server final : public juce::ChangeBroadcaster,
                     private juce::Thread
{
public:
    Server();
    ~Server() override;

    enum class State { looking, starting, ready, away };
    struct Now
    {
        State state = State::looking;
        juce::String text; ///< a sentence for a person
        juce::String version;
        int round = 0; ///< one more each time it answers again after it didn't
    };
    Now getNow() const;

    struct Address
    {
        juce::String base, token;
        bool here = true; ///< this computer's own, at the app's usual port
    };
    Address getAddress() const;
    /** Use the one at `typed` from now on, for every plugin and the app; "" for this computer's.
        Returns what is wrong with the address, or "". */
    juce::String use (const juce::String& typed, const juce::String& token);

    /** A window is open, or was closed. */
    void windowOpened();
    void windowClosed();

    /** What a person types as a base URL ending in '/', or an error. */
    static juce::Result readAddress (const juce::String& typed, juce::String& base);

private:
    class Process;
    struct Package
    {
        juce::File program, files;
        juce::StringArray run;
        juce::Time written;
    };

    void run() override;
    bool ask (const Address&, juce::String& version, juce::String& problem);
    std::unique_ptr<Package> findPackage() const;
    void say (State, const juce::String& text, const juce::String& version = {});
    juce::String tokenFor (const juce::String& saved, bool here) const;
    static juce::File settingsFile();

    juce::var description;
    int port = 0;

    mutable juce::CriticalSection lock;
    Now now;
    juce::String savedBase, savedToken;

    std::atomic<int> windows { 0 };
    std::unique_ptr<Process> ours;
};

} // namespace audio_shell
