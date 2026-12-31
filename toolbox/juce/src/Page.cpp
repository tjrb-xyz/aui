// SPDX-License-Identifier: MIT
#include "Page.h"

#include "AppFiles.h"
#include "WindowPath.h"

namespace audio_shell
{

namespace
{
    /** 128 random bits: what tells the page's own messages from a frame's. */
    juce::String newKey()
    {
        auto random = juce::Random::getSystemRandom();
        random.setSeedRandomly();
        return juce::Uuid().toString() + juce::String::toHexString (random.nextInt64());
    }

    std::optional<juce::WebBrowserComponent::Resource> file (const juce::String& path)
    {
        const auto give = [] (const char* data, int size, const char* type) -> std::optional<juce::WebBrowserComponent::Resource>
        {
            const auto* bytes = reinterpret_cast<const std::byte*> (data);
            return juce::WebBrowserComponent::Resource { { bytes, bytes + size }, type };
        };
        if (path == "/" || path.startsWith ("/?"))
            return give (AppFiles::waiting_html, AppFiles::waiting_htmlSize, "text/html");
        if (path == "/tokens.css")
            return give (AppFiles::tokens_css, AppFiles::tokens_cssSize, "text/css");
        if (path == "/aui.css")
            return give (AppFiles::aui_css, AppFiles::aui_cssSize, "text/css");
        return std::nullopt;
    }
} // namespace

void openOutside (const juce::String& url)
{
    if (url.startsWithIgnoreCase ("https://") || url.startsWithIgnoreCase ("http://"))
        juce::URL (url).launchInDefaultBrowser();
}

juce::WebBrowserComponent::Options Page::makeOptions (const juce::String& origin, const juce::String& token, const juce::String& key, bool ours,
                                                      std::shared_ptr<Heard> heard)
{
    auto* at = new juce::DynamicObject();
    const juce::var words (at);
    at->setProperty ("origin", origin);
    at->setProperty ("key", key);
    const auto app = juce::JUCEApplicationBase::isStandaloneApp();
    at->setProperty ("kind", app ? "app" : "plugin");
    at->setProperty ("sound", (bool) APP_HAS_SOUND);
    at->setProperty ("token", token);
    at->setProperty ("capture", ! ours && ! app); // in the app the page plays by itself, with less delay

    auto options = Options()
                       .withKeepPageLoadedWhenBrowserIsHidden()
                       .withNativeIntegrationEnabled()
                       .withUserScript (juce::String::fromUTF8 (AppFiles::bridge_js, AppFiles::bridge_jsSize).replace ("__AT__", juce::JSON::toString (words, true)))
                       .withEventListener ("page", [key, heard] (const juce::var& e)
                       {
                           if (e["key"].toString() == key && e["m"]["type"].isString())
                               (*heard) (e["m"]);
                       });
    if (ours)
        options = options.withResourceProvider (file);
   #if JUCE_WINDOWS
    options = options.withBackend (Options::Backend::webview2)
                  .withWinWebView2Options (Options::WinWebView2().withUserDataFolder (
                      juce::File::getSpecialLocation (juce::File::windowsLocalAppData).getChildFile ("audio-shell/web/" APP_ID)));
   #endif
    return options;
}

Page::Page (const juce::String& origin, const juce::String& token, const juce::String& first, bool ours, Heard heard)
    : WebBrowserComponent (makeOptions (origin, token, newKey(), ours, std::make_shared<Heard> (std::move (heard))))
{
    goToURL (first);
}

Page::Page (const juce::String& base, const juce::String& token, Heard heard)
    : Page (base.dropLastCharacters (1), token, base.dropLastCharacters (1) + APP_WINDOW_PATH, false, std::move (heard))
{
}

Page::Page (Heard heard)
    : Page (getResourceProviderRoot().dropLastCharacters (1), {}, getResourceProviderRoot(), true, std::move (heard))
{
}

void Page::tell (const juce::var& message) { emitEventIfBrowserIsVisible ("host", message); }

void Page::newWindowAttemptingToLoad (const juce::String& url) { openOutside (url); }

} // namespace audio_shell
