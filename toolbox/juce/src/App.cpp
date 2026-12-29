// SPDX-License-Identifier: MIT
// The standalone app: the plugin's window in a window of its own, on the plugin's own code. One runs at a
// time, and it runs the app's server for audio-shell, browsers and plugins as long as it is open.
#include "Editor.h"

#include <juce_audio_plugin_client/detail/juce_CreatePluginFilter.h>
#include <juce_audio_utils/juce_audio_utils.h>
#include <juce_gui_extra/juce_gui_extra.h>

#include <juce_audio_plugin_client/Standalone/juce_StandaloneFilterWindow.h>

namespace
{

/** With a sound of its own the app opens the computer's audio and MIDI. Without one the page is all there
    is, and it plays by itself. */
class Inside
{
public:
    explicit Inside (juce::PropertySet& s) : settings (s)
    {
        if constexpr ((bool) APP_HAS_SOUND)
            holder = std::make_unique<juce::StandalonePluginHolder> (&settings, false, juce::String(), nullptr,
                                                                     juce::Array<juce::StandalonePluginHolder::PluginInOuts>(), true);
        else
        {
            alone = juce::createPluginFilterOfType (juce::AudioProcessor::wrapperType_Standalone);
            if (juce::MemoryBlock state; state.fromBase64Encoding (settings.getValue ("filterState")) && ! state.isEmpty())
                alone->setStateInformation (state.getData(), (int) state.getSize());
        }
    }

    juce::AudioProcessor& get() { return holder != nullptr ? *holder->processor : *alone; }

    void save()
    {
        if (holder != nullptr)
            return holder->savePluginState();
        juce::MemoryBlock state;
        alone->getStateInformation (state);
        settings.setValue ("filterState", state.toBase64Encoding());
    }

    void showAudio()
    {
        if (holder != nullptr)
            holder->showAudioSettingsDialog();
    }

private:
    juce::PropertySet& settings;
    std::unique_ptr<juce::StandalonePluginHolder> holder;
    std::unique_ptr<juce::AudioProcessor> alone;
};

class MainWindow final : public juce::DocumentWindow, public juce::MenuBarModel
{
public:
    explicit MainWindow (juce::PropertiesFile& s)
        : DocumentWindow (APP_NAME, juce::Colour (0xff1e1e1e), allButtons), settings (s), inside (s)
    {
        setUsingNativeTitleBar (true);
        setContentOwned (inside.get().createEditorAndMakeActive(), true);
        setResizable (true, false);
       #if JUCE_MAC
        setMacMainMenu (this);
       #else
        setMenuBar (this);
       #endif
        if (! restoreWindowStateFromString (settings.getValue ("window")))
            centreWithSize (getWidth(), getHeight());
        setVisible (true);
    }

    ~MainWindow() override
    {
       #if JUCE_MAC
        setMacMainMenu (nullptr);
       #else
        setMenuBar (nullptr);
       #endif
        clearContentComponent(); // the editor before its processor
    }

    void save()
    {
        settings.setValue ("window", getWindowStateAsString());
        inside.save();
    }

    void closeButtonPressed() override { juce::JUCEApplicationBase::getInstance()->systemRequestedQuit(); }

    juce::StringArray getMenuBarNames() override { return { "Window" }; }
    juce::PopupMenu getMenuForIndex (int, const juce::String&) override
    {
        juce::PopupMenu m;
        m.addItem ("Use another server...", [this]
        {
            if (auto* editor = dynamic_cast<audio_shell::Editor*> (getContentComponent()))
                editor->chooseServer();
        });
        if ((bool) APP_HAS_SOUND)
            m.addItem ("Audio and MIDI...", [this] { inside.showAudio(); });
        return m;
    }
    void menuItemSelected (int, int) override {}

private:
    juce::PropertiesFile& settings;
    Inside inside;
};

class App final : public juce::JUCEApplication
{
public:
    const juce::String getApplicationName() override { return APP_NAME; }
    const juce::String getApplicationVersion() override { return APP_VERSION; }
    bool moreThanOneInstanceAllowed() override { return false; }
    void anotherInstanceStarted (const juce::String&) override
    {
        if (window != nullptr)
            window->toFront (true);
    }

    void initialise (const juce::String&) override
    {
        juce::PropertiesFile::Options o;
        o.applicationName = APP_ID;
        o.filenameSuffix = ".settings";
        o.osxLibrarySubFolder = "Application Support";
       #if JUCE_LINUX || JUCE_BSD
        const auto config = juce::SystemStats::getEnvironmentVariable ("XDG_CONFIG_HOME", {});
        o.folderName = (config.startsWithChar ('/') ? config : juce::String ("~/.config")) + "/audio-shell/windows";
       #else
        o.folderName = "audio-shell/windows";
       #endif
        settings = std::make_unique<juce::PropertiesFile> (o);
        window = std::make_unique<MainWindow> (*settings);
    }

    void systemRequestedQuit() override
    {
        if (window != nullptr)
            window->save();
        quit();
    }

    void shutdown() override
    {
        window = nullptr;
        settings = nullptr;
    }

private:
    std::unique_ptr<juce::PropertiesFile> settings;
    std::unique_ptr<MainWindow> window;
};

} // namespace

START_JUCE_APPLICATION (App)
