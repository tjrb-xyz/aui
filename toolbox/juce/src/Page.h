// SPDX-License-Identifier: MIT
#pragma once

#include <juce_gui_extra/juce_gui_extra.h>

namespace audio_shell
{

/** The app's own page, from its own server, in a web view: or the toolbox's page for the time that
    server doesn't answer. page/bridge.js is the page's half of the talk between them. */
class Page final : public juce::WebBrowserComponent
{
public:
    /** What the page sent. Message thread. */
    using Heard = std::function<void (const juce::var& message)>;

    /** The app's page at its server. */
    Page (const juce::String& base, const juce::String& token, Heard heard);
    /** The waiting page, which is in the plugin. */
    explicit Page (Heard heard);

    /** Sends a message to the page. */
    void tell (const juce::var& message);

private:
    Page (const juce::String& origin, const juce::String& token, const juce::String& first, bool ours, Heard heard);
    static Options makeOptions (const juce::String& origin, const juce::String& token, const juce::String& key, bool ours,
                                std::shared_ptr<Heard> heard);

    void newWindowAttemptingToLoad (const juce::String& url) override;
};

/** Opens an address in the person's browser, when it is a web address. */
void openOutside (const juce::String& url);

} // namespace audio_shell
