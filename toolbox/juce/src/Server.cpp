// SPDX-License-Identifier: MIT
#include "Server.h"

#include "AppFiles.h"

#if ! JUCE_WINDOWS
 #include <csignal>
 #include <fcntl.h>
 #include <spawn.h>
 #include <sys/stat.h>
 #include <sys/wait.h>
extern char** environ;
#endif

namespace audio_shell
{

namespace
{
    constexpr int askEveryMs = 2000, askWhileStartingMs = 250, askWhileReadyMs = 5000;
    constexpr int startWithinMs = 30000, stopWithinMs = 5000;

    juce::File home() { return juce::File::getSpecialLocation (juce::File::userHomeDirectory); }

    [[maybe_unused]] juce::File xdg (const char* variable, const char* otherwise)
    {
        const auto value = juce::SystemStats::getEnvironmentVariable (variable, {});
        return value.startsWithChar ('/') ? juce::File (value) : home().getChildFile (otherwise);
    }

    /** {data} and {config} in a description: where a program keeps its files on this system. */
    juce::File place (const juce::String& name)
    {
        if (name == "home")
            return home();

       #if JUCE_MAC
        juce::ignoreUnused (name);
        return home().getChildFile ("Library/Application Support");
       #elif JUCE_WINDOWS
        return juce::File::getSpecialLocation (name == "data" ? juce::File::windowsLocalAppData : juce::File::userApplicationDataDirectory);
       #else
        return name == "data" ? xdg ("XDG_DATA_HOME", ".local/share") : xdg ("XDG_CONFIG_HOME", ".config");
       #endif
    }

    juce::File logFile()
    {
       #if JUCE_MAC
        return home().getChildFile ("Library/Logs/audio-shell/" APP_ID ".log");
       #elif JUCE_WINDOWS
        return juce::File::getSpecialLocation (juce::File::windowsLocalAppData).getChildFile ("audio-shell/" APP_ID ".log");
       #else
        return xdg ("XDG_STATE_HOME", ".local/state").getChildFile ("audio-shell/" APP_ID ".log");
       #endif
    }

    juce::String lastLine (const juce::File& file)
    {
        juce::StringArray lines;
        file.readLines (lines);
        lines.removeEmptyStrings();
        return lines.isEmpty() ? juce::String() : lines[lines.size() - 1].trim().substring (0, 200);
    }
} // namespace

//==============================================================================
/** The server this process started. */
class Server::Process
{
public:
    static std::unique_ptr<Process> start (const Package& what, juce::String& problem)
    {
        auto p = std::unique_ptr<Process> (new Process());
        const auto log = logFile();
        log.getParentDirectory().createDirectory();
        log.deleteFile();
       #if JUCE_WINDOWS
        juce::StringArray words { what.program.getFullPathName() };
        words.addArray (what.run);
        if (p->child.start (words, 0))
            return p;
        problem = what.program.getFullPathName() + " didn't start.";
       #else
        juce::StringArray words { what.program.getFullPathName() };
        words.addArray (what.run);
        std::vector<char*> argv;
        for (auto& w : words)
            argv.push_back (const_cast<char*> (w.toRawUTF8()));
        argv.push_back (nullptr);

        // Nothing of the DAW's goes along but its environment: no open files, no keyboard.
        posix_spawn_file_actions_t files;
        posix_spawn_file_actions_init (&files);
        posix_spawn_file_actions_addopen (&files, 0, "/dev/null", O_RDONLY, 0);
        posix_spawn_file_actions_addopen (&files, 1, log.getFullPathName().toRawUTF8(), O_WRONLY | O_CREAT | O_TRUNC, 0600);
        posix_spawn_file_actions_adddup2 (&files, 1, 2);
        posix_spawnattr_t attributes;
        posix_spawnattr_init (&attributes);
        sigset_t none, usual;
        sigemptyset (&none);
        sigemptyset (&usual);
        for (const auto s : { SIGINT, SIGTERM, SIGPIPE, SIGCHLD })
            sigaddset (&usual, s);
        posix_spawnattr_setsigmask (&attributes, &none);
        posix_spawnattr_setsigdefault (&attributes, &usual);
        posix_spawnattr_setpgroup (&attributes, 0);
        short flags = POSIX_SPAWN_SETSIGMASK | POSIX_SPAWN_SETSIGDEF | POSIX_SPAWN_SETPGROUP;
       #if JUCE_MAC
        flags |= POSIX_SPAWN_CLOEXEC_DEFAULT;
       #endif
        posix_spawnattr_setflags (&attributes, flags);
        const auto error = ::posix_spawn (&p->pid, argv[0], &files, &attributes, argv.data(), environ);
        posix_spawnattr_destroy (&attributes);
        posix_spawn_file_actions_destroy (&files);
        if (error == 0)
            return p;
        p->pid = 0;
        problem = what.program.getFullPathName() + " didn't start: " + juce::String (std::strerror (error)) + ".";
       #endif
        return nullptr;
    }

    ~Process() { stop(); }

    bool isRunning()
    {
       #if JUCE_WINDOWS
        return child.isRunning();
       #else
        if (pid != 0 && ::waitpid (pid, nullptr, WNOHANG) != 0)
            pid = 0;
        return pid != 0;
       #endif
    }

    /** Asks it to end, so that it finishes what it writes, and insists after a while. */
    void stop()
    {
       #if JUCE_WINDOWS
        child.kill();
       #else
        if (! isRunning())
            return;
        ::kill (pid, SIGINT);
        for (const auto until = juce::Time::getMillisecondCounter() + stopWithinMs; juce::Time::getMillisecondCounter() < until;)
        {
            if (! isRunning())
                return;
            juce::Thread::sleep (20);
        }
        ::kill (pid, SIGKILL);
        ::waitpid (pid, nullptr, 0);
        pid = 0;
       #endif
    }

private:
    Process() = default;
   #if JUCE_WINDOWS
    juce::ChildProcess child;
   #else
    pid_t pid = 0;
   #endif
};

//==============================================================================
Server::Server() : Thread ("audio-shell server")
{
    description = juce::JSON::parse (juce::String::fromUTF8 (AppFiles::package_json, AppFiles::package_jsonSize));
    port = description["server"]["port"];
    now.text = "Looking for " APP_NAME "...";

    const auto saved = juce::JSON::parse (settingsFile());
    if (juce::String base; readAddress (saved["address"].toString(), base).wasOk())
    {
        savedBase = base;
        savedToken = saved["token"].toString();
    }
}

Server::~Server()
{
    signalThreadShouldExit();
    notify();
    stopThread (10000 + stopWithinMs);
    ours = nullptr;
}

juce::File Server::settingsFile() { return place ("config").getChildFile ("audio-shell/windows/" APP_ID ".json"); }

Server::Now Server::getNow() const
{
    const juce::ScopedLock sl (lock);
    return now;
}

Server::Address Server::getAddress() const
{
    juce::String base, token;
    {
        const juce::ScopedLock sl (lock);
        base = savedBase;
        token = savedToken;
    }
    const auto here = base.isEmpty();
    return { here ? "http://127.0.0.1:" + juce::String (port) + "/" : base, tokenFor (token, here), here };
}

/** On this computer, the token its server keeps for its own page. */
juce::String Server::tokenFor (const juce::String& saved, bool here) const
{
    const auto path = description["server"]["token_file"].toString();
    if (! here || path.isEmpty())
        return saved;
    const auto root = place (path.fromFirstOccurrenceOf ("{", false, false).upToFirstOccurrenceOf ("}", false, false));
    const auto text = root.getChildFile (path.fromFirstOccurrenceOf ("}/", false, false)).loadFileAsString().trim();
    return text.length() <= 4096 ? text : juce::String();
}

juce::Result Server::readAddress (const juce::String& typed, juce::String& base)
{
    auto text = typed.trim();
    if (text.isEmpty())
        return juce::Result::fail ("Type an address, such as studio.tail1234.ts.net.");
    const auto plain = ! text.contains ("://");
    if (plain)
        text = "http://" + text;
    if (! text.startsWithIgnoreCase ("http://") && ! text.startsWithIgnoreCase ("https://"))
        return juce::Result::fail ("An address starts with http:// or https://.");
    const auto scheme = text.upToFirstOccurrenceOf ("://", true, false).toLowerCase();
    const auto place = text.fromFirstOccurrenceOf ("://", false, false).upToFirstOccurrenceOf ("/", false, false);
    if (place.isEmpty() || ! place.containsOnly ("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.-:[]_"))
        return juce::Result::fail ("That address can't be read.");
    const auto hasPort = place.fromLastOccurrenceOf ("]", false, false).containsChar (':');
    const int usual = juce::JSON::parse (juce::String::fromUTF8 (AppFiles::package_json, AppFiles::package_jsonSize))["server"]["port"];
    base = scheme + place.toLowerCase() + (plain && ! hasPort ? ":" + juce::String (usual) : juce::String()) + "/";
    return juce::Result::ok();
}

juce::String Server::use (const juce::String& typed, const juce::String& token)
{
    juce::String base;
    if (typed.trim().isNotEmpty())
        if (const auto r = readAddress (typed, base); r.failed())
            return r.getErrorMessage();

    auto* o = new juce::DynamicObject();
    const juce::var saved (o);
    o->setProperty ("address", base);
    o->setProperty ("token", base.isEmpty() ? juce::String() : token.trim());
    const auto file = settingsFile();
    file.getParentDirectory().createDirectory();
    {
        // Made empty and private before the token goes in.
        juce::TemporaryFile temporary (file);
        temporary.getFile().create();
       #if ! JUCE_WINDOWS
        ::chmod (temporary.getFile().getFullPathName().toRawUTF8(), 0600);
       #endif
        if (! temporary.getFile().replaceWithText (juce::JSON::toString (saved)) || ! temporary.overwriteTargetFileWithTemporary())
            return file.getFullPathName() + " can't be written.";
       #if ! JUCE_WINDOWS
        ::chmod (file.getFullPathName().toRawUTF8(), 0600);
       #endif
    }
    {
        const juce::ScopedLock sl (lock);
        savedBase = base;
        savedToken = o->getProperty ("token");
    }
    say (State::looking, "Looking for " APP_NAME "...");
    notify();
    return {};
}

void Server::windowOpened()
{
    ++windows;
    startThread();
    notify();
}

void Server::windowClosed()
{
    --windows;
}

void Server::say (State state, const juce::String& text, const juce::String& version)
{
    {
        const juce::ScopedLock sl (lock);
        if (now.state == state && now.text == text && now.version == version)
            return;
        if (state == State::ready && now.state != State::ready)
            ++now.round;
        now.state = state;
        now.text = text;
        now.version = version;
    }
    sendChangeMessage();
}

bool Server::ask (const Address& at, juce::String& version, juce::String& problem)
{
    int status = 0;
    const auto options = juce::URL::InputStreamOptions (juce::URL::ParameterHandling::inAddress)
                             .withConnectionTimeoutMs (4000)
                             .withNumRedirectsToFollow (0)
                             .withStatusCode (&status);
    const auto stream = juce::URL (at.base + ".well-known/audio-shell-app").createInputStream (options);
    if (stream == nullptr)
    {
        problem = "Nothing answers at " + at.base.dropLastCharacters (1) + ".";
        return false;
    }
    juce::MemoryBlock body;
    stream->readIntoMemoryBlock (body, 256 * 1024);
    const auto answer = juce::JSON::parse (body.toString());
    if (status == 200 && answer["id"].toString() == APP_ID && (int) answer["contract"] == 1)
    {
        version = answer["version"].toString().substring (0, 64);
        return true;
    }
    const auto name = answer["name"].toString().substring (0, 60);
    problem = name.isNotEmpty() && answer["id"].toString() != APP_ID
                  ? name + " is at " + at.base.dropLastCharacters (1) + ", not " APP_NAME "."
                  : "Something answers at " + at.base.dropLastCharacters (1) + ", but it doesn't say it is " APP_NAME ". An older " APP_NAME " has to be updated first.";
    return false;
}

/** The server's program: in this app, in the installed app, or in audio-shell's own folder. */
std::unique_ptr<Server::Package> Server::findPackage() const
{
    juce::Array<juce::File> folders;
    const auto me = juce::File::getSpecialLocation (juce::File::currentExecutableFile);
   #if JUCE_MAC
    if (juce::JUCEApplicationBase::isStandaloneApp())
        folders.add (me.getParentDirectory().getSiblingFile ("Resources/package"));
    folders.add (juce::File ("/Applications/" APP_NAME ".app/Contents/Resources/package"));
    folders.add (home().getChildFile ("Applications/" APP_NAME ".app/Contents/Resources/package"));
   #else
    if (juce::JUCEApplicationBase::isStandaloneApp())
        folders.add (me.getSiblingFile ("package"));
   #endif
    // audio-shelld's folder: XDG's on every system, as it reads it.
    const auto config = juce::SystemStats::getEnvironmentVariable ("XDG_CONFIG_HOME", {});
    folders.add ((config.startsWithChar ('/') ? juce::File (config) : home().getChildFile (".config")).getChildFile ("audio-shell/packages/" APP_ID));

    for (const auto& folder : folders)
    {
        // The package's own words, which may be newer than this plugin's.
        const auto its = juce::JSON::parse (folder.getChildFile ("audio-shell.json"));
        const auto program = its["server"]["program"].toString();
        if (its["id"].toString() != APP_ID || program.isEmpty() || program.containsAnyOf ("/\\"))
            continue;
        auto found = std::make_unique<Package>();
        found->program = folder.getChildFile ("bin").getChildFile (program);
        found->files = folder.getChildFile ("files");
        found->written = folder.getChildFile ("audio-shell.json").getLastModificationTime();
        if (! found->program.existsAsFile())
            continue;
        if (const auto* words = its["server"]["run"].getArray())
            for (const auto& w : *words)
                found->run.add (w.toString().replace ("{port}", juce::String (port)).replace ("{files}", found->files.getFullPathName()));
        return found;
    }
    return nullptr;
}

void Server::run()
{
    int rest = 1000;
    juce::uint32 startedAt = 0, again = 0, lookedAt = 0;
    juce::Time from; // when the package was written that ours was started from
    juce::String failed;
    while (! threadShouldExit())
    {
        const auto at = getAddress();
        const auto time = juce::Time::getMillisecondCounter();
        juce::String version, problem;
        auto next = askEveryMs;

        if (ours != nullptr && ! ours->isRunning())
        {
            const auto last = lastLine (logFile());
            failed = last.isEmpty() ? juce::String (APP_NAME " stopped.") : APP_NAME " stopped: " + last;
            ours = nullptr;
            again = time + (juce::uint32) rest;
            rest = juce::jmin (rest * 2, 60000);
        }

        // An update of the app put a newer package there: the one started from the old one makes way.
        if (ours != nullptr && time - lookedAt > 5000)
        {
            lookedAt = time;
            if (const auto package = findPackage(); package != nullptr && package->written != from)
            {
                say (State::starting, "Updating " APP_NAME "...");
                ours = nullptr;
                again = time;
            }
        }

        if (ask (at, version, problem))
        {
            failed.clear();
            rest = 1000;
            next = askWhileReadyMs;
            say (State::ready, APP_NAME " " + version + " answers at " + at.base.dropLastCharacters (1) + ".", version);
        }
        else if (threadShouldExit())
            break;
        else if (! at.here)
            say (State::away, problem);
        else if (ours != nullptr)
        {
            next = askWhileStartingMs;
            if (time - startedAt > (juce::uint32) startWithinMs)
                say (State::away, APP_NAME " was started, but it doesn't answer. Its log is " + logFile().getFullPathName() + ".");
            else
                say (State::starting, "Starting " APP_NAME "...");
        }
        else if (windows.load() > 0 && time >= again && ! problem.contains (" is at ") && ! problem.startsWith ("Something"))
        {
            if (const auto package = findPackage())
            {
                say (State::starting, "Starting " APP_NAME "...");
                ours = Process::start (*package, failed);
                from = package->written;
                startedAt = time;
                next = askWhileStartingMs;
                if (ours == nullptr)
                {
                    again = time + (juce::uint32) rest;
                    rest = juce::jmin (rest * 2, 60000);
                    say (State::away, failed);
                }
            }
            else
                say (State::away, APP_NAME " isn't running on this computer. Open the " APP_NAME " app or audio-shell, and this window goes on by itself.");
        }
        else
            say (State::away, failed.isNotEmpty() ? failed + " It is tried again in a moment." : problem);

        // With no window open and nothing of ours, there is nobody to ask for.
        wait (windows.load() > 0 || ours != nullptr ? next : -1);
    }
}

} // namespace audio_shell
