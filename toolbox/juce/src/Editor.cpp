// SPDX-License-Identifier: MIT
#include "Editor.h"

namespace audio_shell
{

Editor::Editor (Processor& p) : AudioProcessorEditor (p), processor (p), server (p.getAppServer())
{
    const auto size = p.size; // the limits below resize the window, which writes p.size
    setResizable (true, true);
    setResizeLimits (300, 200, 4000, 3000);
    setSize (size.x, size.y);
    p.setWindow (this);
    server.addChangeListener (this);
    server.windowOpened();
    show();
    startTimerHz (10);
}

Editor::~Editor()
{
    server.windowClosed();
    server.removeChangeListener (this);
    processor.setWindow (nullptr);
}

void Editor::paint (juce::Graphics& g) { g.fillAll (juce::Colour (0xff1e1e1e)); }

void Editor::resized()
{
    processor.size = { getWidth(), getHeight() };
    if (page != nullptr)
        page->setBounds (getLocalBounds());
}

/** The page of the server that answers now. A server that went away and came back may be a newer one,
    so its page is loaded again: that is how an update of the app reaches an open window. */
void Editor::show()
{
    const auto now = server.getNow();
    const auto at = server.getAddress();
    const auto want = now.state == Server::State::ready && ! choosing ? at.base + " " + juce::String (now.round) : juce::String();
    // Its page stays up while the server is away for a moment. The app says so itself.
    const auto keep = want.isEmpty() && ! choosing && shown.startsWith (at.base + " ");
    if (page == nullptr || (want != shown && ! keep))
    {
        page = nullptr;
        ready = false;
        shown = want;
        lastContext.clear();
        page = want.isEmpty() ? std::make_unique<Page> ([this] (const juce::var& m) { hearWaiting (m); })
                              : std::make_unique<Page> (at.base, at.token, [this] (const juce::var& m) { hear (m); });
        addAndMakeVisible (*page);
        page->setBounds (getLocalBounds());
    }
    if (shown.isEmpty())
        sayServer();
}

void Editor::changeListenerCallback (juce::ChangeBroadcaster*) { show(); }

void Editor::hear (const juce::var& m)
{
    const auto type = m["type"].toString();
    if (type == "app.ready")
    {
        ready = true;
        lastContext.clear();
        sayContext();
    }
    else if (type == "page.save")
        save (m["name"].toString(), m["data"].toString());
    else if (type == "page.problem")
        juce::NativeMessageBox::showMessageBoxAsync (juce::MessageBoxIconType::WarningIcon, APP_NAME, m["text"].toString().substring (0, 500));
    else if (type == "server.choose")
        juce::MessageManager::callAsync ([self = juce::Component::SafePointer<Editor> (this)]
        {
            if (self != nullptr)
                self->chooseServer();
        });
    processor.hear (m);
}

/** The waiting page, by a person's wish: to use another server though this one answers. */
void Editor::chooseServer()
{
    choosing = true;
    show();
}

void Editor::save (const juce::String& name, const juce::String& base64)
{
    auto bytes = std::make_shared<juce::MemoryOutputStream>();
    if (! juce::Base64::convertFromBase64 (*bytes, base64))
        return;
    const auto safe = juce::File::createLegalFileName (name).trimCharactersAtStart (".").substring (0, 200);
    const auto home = juce::File::getSpecialLocation (juce::File::userHomeDirectory);
    const auto folder = home.getChildFile ("Downloads").isDirectory() ? home.getChildFile ("Downloads") : home;
    chooser = std::make_unique<juce::FileChooser> ("Save " + safe, folder.getChildFile (safe.isEmpty() ? juce::String ("download") : safe));
    chooser->launchAsync (juce::FileBrowserComponent::saveMode | juce::FileBrowserComponent::canSelectFiles | juce::FileBrowserComponent::warnAboutOverwriting,
                          [bytes] (const juce::FileChooser& c)
                          {
                              const auto to = c.getResult();
                              if (to != juce::File() && ! to.replaceWithData (bytes->getData(), bytes->getDataSize()))
                                  juce::NativeMessageBox::showMessageBoxAsync (juce::MessageBoxIconType::WarningIcon, APP_NAME, to.getFullPathName() + " couldn't be written.");
                          });
}

void Editor::hearWaiting (const juce::var& m)
{
    const auto type = m["type"].toString();
    if (type == "app.ready")
    {
        ready = true;
        sayServer();
    }
    else if (type == "server.back")
    {
        choosing = false;
        juce::MessageManager::callAsync ([self = juce::Component::SafePointer<Editor> (this)]
        {
            if (self != nullptr)
                self->show();
        });
    }
    else if (type == "server.use")
    {
        const auto problem = server.use (m["address"].toString(), m["token"].toString());
        // The page this belongs to may go: not while it is still talking.
        juce::MessageManager::callAsync ([self = juce::Component::SafePointer<Editor> (this), problem]
        {
            if (self == nullptr)
                return;
            if (problem.isNotEmpty())
                return self->sayServer (problem);
            self->choosing = false;
            self->show();
        });
    }
}

void Editor::tell (const juce::var& message)
{
    if (page != nullptr && ready && shown.isNotEmpty())
        page->tell (message);
}

void Editor::sayServer (const juce::String& problem)
{
    if (! ready || page == nullptr)
        return;
    const auto now = server.getNow();
    const auto at = server.getAddress();
    auto* m = new juce::DynamicObject();
    m->setProperty ("type", "host.server");
    m->setProperty ("name", APP_NAME);
    m->setProperty ("text", problem.isEmpty() ? now.text : problem);
    m->setProperty ("address", at.here ? juce::String() : at.base.dropLastCharacters (1));
    m->setProperty ("open", ! at.here || choosing);
    m->setProperty ("back", choosing);
    page->tell (juce::var (m));
}

/** What the DAW has open, when it changed: and the playhead when it stops or jumps, or four times a
    second. */
void Editor::sayContext()
{
    if (! ready || shown.isEmpty() || page == nullptr)
        return;
    const auto t = processor.getTransport();
    const auto host = processor.getHostName();
    auto* m = new juce::DynamicObject();
    const juce::var message (m);
    m->setProperty ("type", "host.context");
    if (host.isNotEmpty())
        m->setProperty ("app", host);
    m->setProperty ("track", processor.getTrackName());
    if (t.bpm > 0.0)
        m->setProperty ("bpm", std::round (t.bpm * 1000.0) / 1000.0);
    if (t.beatsPerBar > 0)
        m->setProperty ("beatsPerBar", t.beatsPerBar);
    m->setProperty ("playing", t.playing);
    const auto same = juce::JSON::toString (message, true);
    m->setProperty ("beat", std::round (t.beat * 100.0) / 100.0);
    const auto whole = juce::JSON::toString (message, true);

    const auto time = juce::Time::getMillisecondCounter();
    if (whole == lastContext || (t.playing && lastContext.startsWith (same.dropLastCharacters (1)) && time - lastBeatAt < 250))
        return;
    lastContext = whole;
    lastBeatAt = time;
    page->tell (message);
}

void Editor::timerCallback() { sayContext(); }

void Editor::drag (const juce::StringArray& files)
{
    juce::DragAndDropContainer::performExternalDragDropOfFiles (files, false, page.get());
}

} // namespace audio_shell
