// SPDX-License-Identifier: MIT
#pragma once

#include <juce_audio_processors/juce_audio_processors.h>

#include <memory>

namespace audio_shell
{

/** Where the track's time is, for one block. */
struct Transport
{
    double bpm = 0.0; ///< 0 when the host has none
    int beatsPerBar = 0;
    bool playing = false;
    double beat = 0.0;
};

/** What the plugin offers the app's own sound. Safe from any thread but the audio thread, unless it
    says otherwise. */
class Host
{
public:
    virtual ~Host() = default;

    struct Address
    {
        juce::String base; ///< ends in '/', such as "http://127.0.0.1:7878/"
        juce::String token;
    };
    /** Where the app's server is. It may not be running. */
    virtual Address getServer() const = 0;

    virtual juce::AudioProcessorValueTreeState& getParameters() noexcept = 0;
    virtual juce::String getTrackName() const = 0;
    /** The DAW's name, or "" for the standalone app. */
    virtual juce::String getHostName() const = 0;

    /** Sends {type: "app.sound", body} to the page, if one is open. Message thread. */
    virtual void tellPage (const juce::var& body) = 0;
    /** The project has something new to save. Message thread. */
    virtual void changed() = 0;
    /** Starts a drag of these files out of the window, onto a track or a folder. Message thread,
        while the mouse is down in the page. */
    virtual void drag (const juce::StringArray& files) = 0;
};

/** The app's own sound: what must play in time with the track, so it can't be in the page.

    An app without one leaves out `plugin.sound` in its description. */
class Sound
{
public:
    virtual ~Sound() = default;

    virtual void prepare (double sampleRate, int maximumBlockSize) = 0;
    virtual void release() {}
    /** The audio thread: never allocate, lock or wait. `audio` holds the track's sound for an effect
        and silence for an instrument. */
    virtual void process (juce::AudioBuffer<float>& audio, juce::MidiBuffer& midi, const Transport& at) noexcept = 0;

    /** What the project keeps. A change to it needs Host::changed(). Both of these may be called on a
        thread of the DAW's own, while process() runs. */
    virtual juce::ValueTree save() { return {}; }
    virtual void restore (const juce::ValueTree&) {}

    /** The page sent {type: "app.sound", body}. Message thread. */
    virtual void fromPage (const juce::var&) {}
    /** A page is open and listens: say how things are. Message thread. */
    virtual void pageOpened() {}
    /** The person chose another server. Message thread. */
    virtual void serverChanged() {}
};

/** The app defines these two. */
std::unique_ptr<Sound> makeSound (Host&);
void addParameters (juce::AudioProcessorValueTreeState::ParameterLayout&);

} // namespace audio_shell
