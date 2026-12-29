// SPDX-License-Identifier: MIT
// Opens a plugin the way a DAW does, and says what it found:
//   audio-shell-check PLUGIN [--window=SECONDS] [--state=FILE] [--save=FILE] [--wav=FILE] [--note=N]
// It plays a note, saves and restores the project's state, and with --window keeps the window open so
// that a person or a script can look at it. It ends with 0 when all of it worked.

#include <juce_audio_formats/juce_audio_formats.h>
#include <juce_audio_processors/juce_audio_processors.h>

#include <iostream>

#if JUCE_MAC
 #include <AudioToolbox/AudioToolbox.h>
#endif

namespace
{

#if JUCE_MAC
/** macOS knows only the AUs that are installed. This tells it of one that isn't, for this program alone. */
bool introduce (const juce::File& component)
{
    const auto path = component.getFullPathName().toCFString();
    const auto url = CFURLCreateWithFileSystemPath (nullptr, path, kCFURLPOSIXPathStyle, true);
    CFRelease (path);
    if (url == nullptr)
        return false;
    const auto bundle = CFBundleCreate (nullptr, url); // kept: the plugin's code is in it
    CFRelease (url);
    if (bundle == nullptr)
        return false;
    const auto list = static_cast<CFArrayRef> (CFBundleGetValueForInfoDictionaryKey (bundle, CFSTR ("AudioComponents")));
    if (list == nullptr || CFArrayGetCount (list) == 0)
        return false;
    const auto about = static_cast<CFDictionaryRef> (CFArrayGetValueAtIndex (list, 0));
    const auto text = [about] (CFStringRef key) { return static_cast<CFStringRef> (CFDictionaryGetValue (about, key)); };
    const auto code = [&text] (CFStringRef key) -> OSType
    {
        const auto four = text (key) != nullptr ? juce::String::fromCFString (text (key)) : juce::String();
        OSType n = 0;
        for (int i = 0; i < 4; ++i)
            n = (n << 8) | (OSType) (four[i] & 0xff);
        return n;
    };
    if (text (CFSTR ("factoryFunction")) == nullptr || text (CFSTR ("name")) == nullptr)
        return false;
    const auto factory = reinterpret_cast<AudioComponentFactoryFunction> (CFBundleGetFunctionPointerForName (bundle, text (CFSTR ("factoryFunction"))));
    if (factory == nullptr)
        return false;
    const AudioComponentDescription d { code (CFSTR ("type")), code (CFSTR ("subtype")), code (CFSTR ("manufacturer")), 0, 0 };
    return AudioComponentRegister (&d, text (CFSTR ("name")), 1, factory) != nullptr;
}
#endif

constexpr double rate = 48000.0;
constexpr int block = 512;

/** A DAW that plays at 120 bpm. */
struct Head final : juce::AudioPlayHead
{
    juce::Optional<PositionInfo> getPosition() const override
    {
        PositionInfo p;
        p.setBpm (120.0);
        p.setTimeSignature (TimeSignature { 4, 4 });
        p.setIsPlaying (true);
        p.setTimeInSamples (at);
        p.setPpqPosition ((double) at / rate * 2.0);
        return p;
    }
    juce::int64 at = 0;
};

class Check final : public juce::JUCEApplication, private juce::Timer, private juce::Thread
{
public:
    Check() : Thread ("audio") {}
    const juce::String getApplicationName() override { return "audio-shell-check"; }
    const juce::String getApplicationVersion() override { return "1"; }
    bool moreThanOneInstanceAllowed() override { return true; }

    void initialise (const juce::String&) override
    {
        const juce::ArgumentList args ("audio-shell-check", getCommandLineParameterArray());
        const auto value = [&args] (const char* flag) { return args.getValueForOption (flag); };
        if (args.size() == 0)
            return fail ("Give it a plugin: a .vst3 or a .component.");
        const auto file = args[0].resolveAsFile();
        seconds = value ("--window").getIntValue();
        wav = value ("--wav");
        note = value ("--note").isEmpty() ? 36 : value ("--note").getIntValue();

       #if JUCE_MAC
        if (file.hasFileExtension ("component") && ! introduce (file))
            return fail ("macOS doesn't take " + file.getFullPathName() + " for an AU.");
       #endif

        addDefaultFormatsToManager (formats);
        juce::OwnedArray<juce::PluginDescription> found;
        for (auto* f : formats.getFormats())
            if (f->fileMightContainThisPluginType (file.getFullPathName()))
                f->findAllTypesForFile (found, file.getFullPathName());
        if (found.isEmpty())
            return fail ("No plugin was found in " + file.getFullPathName() + ".");
        const auto& d = *found[0];
        say (d.pluginFormatName + ": " + d.name + " " + d.version + " by " + d.manufacturerName + ", " + (d.isInstrument ? "instrument" : "effect") + ", "
             + d.category);

        juce::String error;
        plugin = formats.createPluginInstance (d, rate, block, error);
        if (plugin == nullptr)
            return fail (error);
        sounds = ! d.isInstrument;
        plugin->setPlayHead (&head);
        plugin->enableAllBuses();
        plugin->prepareToPlay (rate, block);

        if (const auto from = value ("--state"); from.isNotEmpty())
        {
            juce::MemoryBlock state;
            if (! juce::File::getCurrentWorkingDirectory().getChildFile (from).loadFileAsData (state))
                return fail (from + " can't be read.");
            plugin->setStateInformation (state.getData(), (int) state.getSize());
        }
        saveTo = value ("--save");
        juce::AudioProcessor::TrackProperties track;
        track.name = "Drums";
        plugin->updateTrackProperties (track);

        if (seconds > 0)
        {
            if (! plugin->hasEditor())
                return fail ("It has no window.");
            editor.reset (plugin->createEditorAndMakeActive());
            if (editor == nullptr)
                return fail ("Its window didn't open.");
            window = std::make_unique<juce::DocumentWindow> (d.name, juce::Colours::black, 0);
            window->setUsingNativeTitleBar (true);
            window->setContentNonOwned (editor.get(), true);
            window->setTopLeftPosition (0, 0);
            window->setVisible (true);
            say ("Window: " + juce::String (editor->getWidth()) + " x " + juce::String (editor->getHeight()));
        }
        startThread();
        startTimer (juce::jmax (1500, seconds * 1000));
    }

    void shutdown() override
    {
        stopThread (2000);
        window = nullptr;
        editor = nullptr;
        plugin = nullptr;
    }

private:
    /** The DAW's audio, in real time. The note comes once a second. */
    void run() override
    {
        juce::AudioBuffer<float> audio (juce::jmax (2, plugin->getTotalNumInputChannels(), plugin->getTotalNumOutputChannels()), block);
        const auto start = juce::Time::getMillisecondCounterHiRes();
        while (! threadShouldExit())
        {
            audio.clear();
            // What the track already has, for an effect: a quarter of full scale at 440 Hz.
            for (int i = 0; sounds && i < block; ++i)
                for (int ch = 0; ch < 2; ++ch)
                    audio.setSample (ch, i, 0.25f * (float) std::sin (juce::MathConstants<double>::twoPi * 440.0 * (double) (head.at + i) / rate));
            juce::MidiBuffer midi;
            const auto within = head.at % (juce::int64) rate;
            if (within < block)
                midi.addEvent (juce::MidiMessage::noteOn (1, note, 0.8f), 0);
            else if (within >= (juce::int64) (rate / 2) && within < (juce::int64) (rate / 2) + block)
                midi.addEvent (juce::MidiMessage::noteOff (1, note), 0);
            plugin->processBlock (audio, midi);
            for (int ch = 0; ch < 2; ++ch)
                heard.insert (heard.end(), audio.getReadPointer (ch), audio.getReadPointer (ch) + block);
            peak = juce::jmax (peak, audio.getMagnitude (0, block));
            head.at += block;
            const auto due = start + (double) head.at / rate * 1000.0 - juce::Time::getMillisecondCounterHiRes();
            if (due > 1.0)
                wait (due);
        }
    }

    void timerCallback() override
    {
        stopTimer();
        stopThread (2000);
        say ("Loudest sample: " + juce::String (peak, 4) + " in " + juce::String ((double) head.at / rate, 1) + " s");

        juce::MemoryBlock first, second;
        plugin->getStateInformation (first);
        plugin->setStateInformation (first.getData(), (int) first.getSize());
        plugin->getStateInformation (second);
        say ("State: " + juce::String (first.getSize()) + " bytes" + (first == second ? ", the same after a restore" : ""));
        if (first != second)
            return fail ("Its state changed on the way through a project.");
        if (saveTo.isNotEmpty() && ! juce::File::getCurrentWorkingDirectory().getChildFile (saveTo).replaceWithData (first.getData(), first.getSize()))
            return fail (saveTo + " can't be written.");
        if (wav.isNotEmpty() && ! write())
            return fail (wav + " can't be written.");
        say ("Done.");
        quit();
    }

    bool write()
    {
        const auto file = juce::File::getCurrentWorkingDirectory().getChildFile (wav);
        file.deleteFile();
        std::unique_ptr<juce::OutputStream> out = file.createOutputStream();
        if (out == nullptr)
            return false;
        const auto writer = juce::WavAudioFormat().createWriterFor (out, juce::AudioFormatWriterOptions{}.withSampleRate (rate).withNumChannels (2).withBitsPerSample (16));
        const auto blocks = (int) heard.size() / (2 * block);
        for (int b = 0; writer != nullptr && b < blocks; ++b)
        {
            const float* sides[] { heard.data() + 2 * b * block, heard.data() + (2 * b + 1) * block };
            if (! writer->writeFromFloatArrays (sides, 2, block))
                return false;
        }
        return writer != nullptr;
    }

    static void say (const juce::String& text) { std::cout << text << std::endl; }
    void fail (const juce::String& text)
    {
        std::cerr << text << std::endl;
        setApplicationReturnValue (1);
        quit();
    }

    juce::AudioPluginFormatManager formats;
    std::unique_ptr<juce::AudioPluginInstance> plugin;
    std::unique_ptr<juce::AudioProcessorEditor> editor;
    std::unique_ptr<juce::DocumentWindow> window;
    Head head;
    std::vector<float> heard;
    float peak = 0.0f;
    bool sounds = false;
    int seconds = 0, note = 36;
    juce::String wav, saveTo;
};

} // namespace

START_JUCE_APPLICATION (Check)
