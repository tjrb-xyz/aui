// SPDX-License-Identifier: MIT
#include "Processor.h"

#include "Editor.h"

namespace audio_shell
{

namespace
{
    juce::AudioProcessorValueTreeState::ParameterLayout layout()
    {
        juce::AudioProcessorValueTreeState::ParameterLayout l;
        addParameters (l);
        return l;
    }
} // namespace

juce::AudioProcessor::BusesProperties Processor::buses()
{
    const auto b = BusesProperties().withOutput ("Output", juce::AudioChannelSet::stereo(), true);
    return APP_IS_INSTRUMENT ? b : b.withInput ("Input", juce::AudioChannelSet::stereo(), true);
}

Processor::Processor()
    : AudioProcessor (buses()),
      parameters (*this, nullptr, "parameters", layout()),
      sound (makeSound (*this))
{
    lastBase = server->getAddress().base;
    server->addChangeListener (this);
}

Processor::~Processor()
{
    server->removeChangeListener (this);
    sound = nullptr;
}

//==============================================================================
void Processor::prepareToPlay (double sampleRate, int samplesPerBlock)
{
    pageSound.prepare (sampleRate);
    if (sound != nullptr)
        sound->prepare (sampleRate, samplesPerBlock);
}

void Processor::releaseResources()
{
    if (sound != nullptr)
        sound->release();
}

bool Processor::isBusesLayoutSupported (const BusesLayout& l) const
{
    const auto out = l.getMainOutputChannelSet();
    if (out != juce::AudioChannelSet::mono() && out != juce::AudioChannelSet::stereo())
        return false;
    return APP_IS_INSTRUMENT || l.getMainInputChannelSet() == out;
}

void Processor::processBlock (juce::AudioBuffer<float>& audio, juce::MidiBuffer& midi)
{
    juce::ScopedNoDenormals noDenormals;
    Transport at;
    if (auto* head = getPlayHead())
        if (const auto p = head->getPosition())
        {
            at.bpm = p->getBpm().orFallback (0.0);
            at.playing = p->getIsPlaying();
            at.beat = p->getPpqPosition().orFallback (0.0);
            if (const auto time = p->getTimeSignature())
                at.beatsPerBar = time->numerator;
        }
    bpm.store (at.bpm, std::memory_order_relaxed);
    beat.store (at.beat, std::memory_order_relaxed);
    beatsPerBar.store (at.beatsPerBar, std::memory_order_relaxed);
    playing.store (at.playing, std::memory_order_relaxed);

    if (APP_IS_INSTRUMENT)
        audio.clear();
    if (sound != nullptr)
        sound->process (audio, midi, at);
    pageSound.addTo (audio);
    midi.clear();
}

Transport Processor::getTransport() const noexcept { return { bpm.load(), beatsPerBar.load(), playing.load(), beat.load() }; }

//==============================================================================
juce::AudioProcessorEditor* Processor::createEditor() { return new Editor (*this); }

void Processor::getStateInformation (juce::MemoryBlock& data)
{
    juce::ValueTree root ("audio-shell");
    root.setProperty ("version", 1, nullptr).setProperty ("width", size.x, nullptr).setProperty ("height", size.y, nullptr);
    root.appendChild (parameters.copyState(), nullptr);
    if (sound != nullptr)
        if (const auto its = sound->save(); its.isValid())
        {
            juce::ValueTree holder ("sound");
            holder.appendChild (its.createCopy(), nullptr);
            root.appendChild (holder, nullptr);
        }
    if (const auto xml = root.createXml())
        copyXmlToBinary (*xml, data);
}

void Processor::setStateInformation (const void* data, int bytes)
{
    const auto xml = getXmlFromBinary (data, bytes);
    if (xml == nullptr)
        return;
    const auto root = juce::ValueTree::fromXml (*xml);
    // A plugin the app had before the toolbox made this one, with the same codes: its state is the
    // sound's own, with its parameters inside.
    const auto ours = root.hasType ("audio-shell");
    if (const auto saved = root.getChildWithName (parameters.state.getType()); saved.isValid())
        parameters.replaceState (saved.createCopy());
    if (ours)
        size = { juce::jlimit (300, 4000, (int) root.getProperty ("width", size.x)), juce::jlimit (200, 3000, (int) root.getProperty ("height", size.y)) };
    if (sound != nullptr)
        if (const auto its = ours ? root.getChildWithName ("sound").getChild (0) : root; its.isValid())
            sound->restore (its);
}

void Processor::updateTrackProperties (const TrackProperties& p)
{
    if (p.name.has_value())
    {
        const juce::ScopedLock sl (nameLock);
        trackName = *p.name;
    }
}

//==============================================================================
Host::Address Processor::getServer() const
{
    const auto at = server->getAddress();
    return { at.base, at.token };
}

juce::String Processor::getTrackName() const
{
    const juce::ScopedLock sl (nameLock);
    return trackName;
}

juce::String Processor::getHostName() const
{
    if (wrapperType == wrapperType_Standalone)
        return {};
    const juce::String name (juce::PluginHostType().getHostDescription());
    return name == "Unknown" ? juce::String() : name;
}

void Processor::tellPage (const juce::var& body)
{
    if (window == nullptr)
        return;
    auto* m = new juce::DynamicObject();
    m->setProperty ("type", "app.sound");
    m->setProperty ("body", body);
    window->tell (juce::var (m));
}

void Processor::changed() { updateHostDisplay (ChangeDetails{}.withNonParameterStateChanged (true)); }

void Processor::drag (const juce::StringArray& files)
{
    if (window != nullptr && ! files.isEmpty())
        window->drag (files);
}

void Processor::setWindow (Window* w) { window = w; }

void Processor::hear (const juce::var& m)
{
    const auto type = m["type"].toString();
    if (type == "page.sound")
        pageSound.push (m["pcm"].toString(), m["rate"]);
    else if (type == "page.open")
        openOutside (m["url"].toString());
    else if (sound == nullptr)
        return;
    else if (type == "app.ready")
        sound->pageOpened();
    else if (type == "app.sound")
        sound->fromPage (m["body"]);
}

void Processor::changeListenerCallback (juce::ChangeBroadcaster*)
{
    if (const auto base = server->getAddress().base; base != lastBase)
    {
        lastBase = base;
        if (sound != nullptr)
            sound->serverChanged();
    }
}

} // namespace audio_shell

juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter() { return new audio_shell::Processor(); }
