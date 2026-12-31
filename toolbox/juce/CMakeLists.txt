# SPDX-License-Identifier: MIT
# One audio-shell app as a standalone app, a VST3 and an AU, through JUCE. toolbox/build.mjs writes
# AUDIO_SHELL_APP, a file of set() lines from the app's audio-shell.json, and runs this.
cmake_minimum_required(VERSION 3.22)

if(NOT EXISTS "${AUDIO_SHELL_APP}")
    message(FATAL_ERROR "Run toolbox/build.mjs, which describes the app to this project (AUDIO_SHELL_APP).")
endif()
include("${AUDIO_SHELL_APP}")

project(audio_shell_app VERSION "${APP_VERSION}" LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
if(APPLE)
    set(CMAKE_OSX_DEPLOYMENT_TARGET "11.0" CACHE STRING "Minimum macOS version")
endif()
if(NOT CMAKE_BUILD_TYPE AND NOT CMAKE_CONFIGURATION_TYPES)
    set(CMAKE_BUILD_TYPE Release)
endif()

# JUCE is fetched at a pinned tag and never kept here. It is dual licensed (AGPLv3, or a JUCE
# licence): who publishes what this makes needs one that covers it (aui-docs/THIRD-PARTY.md).
# For a checkout that is there already: toolbox/build.mjs --juce DIR.
include(FetchContent)
FetchContent_Declare(JUCE
    GIT_REPOSITORY https://github.com/juce-framework/JUCE.git
    GIT_TAG 9.0.6
    GIT_SHALLOW TRUE)
FetchContent_MakeAvailable(JUCE)
# A tag can be moved, and a shallow fetch can't ask for a commit. So the commit is checked after it.
if(NOT FETCHCONTENT_SOURCE_DIR_JUCE)
    execute_process(COMMAND git -C "${juce_SOURCE_DIR}" rev-parse HEAD OUTPUT_VARIABLE juce_commit OUTPUT_STRIP_TRAILING_WHITESPACE)
    if(NOT juce_commit STREQUAL "654bdbc7a9db0dae90849b44abe91f339e9f0768")
        message(FATAL_ERROR "JUCE 9.0.6 is not the commit this was made with: ${juce_commit}")
    endif()
endif()

set_directory_properties(PROPERTIES
    JUCE_COMPANY_NAME "${APP_MAKER}"
    JUCE_COMPANY_WEBSITE "${APP_WEBSITE}")

set(formats Standalone)
if(APP_IS_PLUGIN)
    list(APPEND formats VST3)
    if(APPLE)
        list(APPEND formats AU)
    endif()
endif()
if(APP_KIND STREQUAL "instrument")
    set(instrument TRUE)
    set(au_type kAudioUnitType_MusicDevice)
else()
    set(instrument FALSE)
    set(au_type kAudioUnitType_Effect)
endif()

juce_add_plugin(audio_shell_app
    PRODUCT_NAME "${APP_NAME}"
    PLUGIN_NAME "${APP_NAME}"
    DESCRIPTION "${APP_SUMMARY}"
    BUNDLE_ID "${APP_BUNDLE_ID}"
    PLUGIN_MANUFACTURER_CODE ${APP_MAKER_CODE}
    PLUGIN_CODE ${APP_CODE}
    FORMATS ${formats}
    IS_SYNTH ${instrument}
    NEEDS_MIDI_INPUT ${instrument}
    EDITOR_WANTS_KEYBOARD_FOCUS TRUE
    VST3_CATEGORIES ${APP_CATEGORIES}
    AU_MAIN_TYPE ${au_type}
    NEEDS_CURL TRUE
    NEEDS_WEB_BROWSER TRUE
    NEEDS_WEBVIEW2 TRUE
    MICROPHONE_PERMISSION_ENABLED TRUE
    MICROPHONE_PERMISSION_TEXT "${APP_NAME} hears an input when you choose one or record."
    # The app's page is plain http on this computer or the tailnet.
    PLIST_TO_MERGE "<plist><dict><key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/><key>NSAllowsArbitraryLoadsInWebContent</key><true/></dict></dict></plist>"
    ICON_BIG "${APP_ICON}"
    COPY_PLUGIN_AFTER_BUILD FALSE)

set(kit "${CMAKE_CURRENT_SOURCE_DIR}/../../dist")
juce_add_binary_data(audio_shell_files HEADER_NAME AppFiles.h NAMESPACE AppFiles SOURCES
    page/bridge.js
    page/waiting.html
    "${kit}/tokens.css"
    "${kit}/aui.css"
    "${APP_PACKAGE_JSON}")

target_sources(audio_shell_app PRIVATE
    src/Editor.cpp
    src/Page.cpp
    src/PageSound.cpp
    src/Processor.cpp
    src/Server.cpp)
target_include_directories(audio_shell_app PRIVATE src)
target_sources(audio_shell_app_Standalone PRIVATE src/App.cpp)

# The app's own sound: its .cmake file adds sources, include folders and libraries to
# audio_shell_sound. Without one, a track's sound passes through and the page is heard on it.
add_library(audio_shell_sound INTERFACE)
target_include_directories(audio_shell_sound INTERFACE src)
if(APP_SOUND)
    include("${APP_SOUND}")
else()
    target_sources(audio_shell_sound INTERFACE ${CMAKE_CURRENT_SOURCE_DIR}/src/NoSound.cpp)
endif()

# Not a definition like the others below: CMake drops one that has a # in it, as a page's own routes do.
file(CONFIGURE OUTPUT app/WindowPath.h CONTENT "#pragma once\n#define APP_WINDOW_PATH \"@APP_WINDOW_PATH@\"\n" @ONLY)
target_include_directories(audio_shell_app PRIVATE ${CMAKE_CURRENT_BINARY_DIR}/app)

target_compile_definitions(audio_shell_app
    PUBLIC
        JUCE_WEB_BROWSER=1
        JUCE_USE_WIN_WEBVIEW2_WITH_STATIC_LINKING=1
        JUCE_USE_CURL=1
        JUCE_LOAD_CURL_SYMBOLS_LAZILY=1
        JUCE_VST3_CAN_REPLACE_VST2=0
        JUCE_STRICT_REFCOUNTEDPOINTER=1
        JUCE_USE_CUSTOM_PLUGIN_STANDALONE_APP=1
    PRIVATE
        APP_ID="${APP_ID}"
        APP_NAME="${APP_NAME}"
        APP_VERSION="${APP_VERSION}"
        APP_WINDOW_WIDTH=${APP_WINDOW_WIDTH}
        APP_WINDOW_HEIGHT=${APP_WINDOW_HEIGHT}
        APP_IS_INSTRUMENT=$<BOOL:${instrument}>
        APP_HAS_SOUND=$<BOOL:${APP_SOUND}>)

option(AUDIO_SHELL_QUICK "Leave out link-time optimisation, for a build to try" OFF)
target_link_libraries(audio_shell_app
    PRIVATE
        audio_shell_files
        audio_shell_sound
        juce::juce_audio_utils
        juce::juce_gui_extra
    PUBLIC
        juce::juce_recommended_config_flags
        $<$<NOT:$<BOOL:${AUDIO_SHELL_QUICK}>>:juce::juce_recommended_lto_flags>
        juce::juce_recommended_warning_flags)

# A small host that opens what was made the way a DAW does (check/Check.cpp).
option(AUDIO_SHELL_CHECK "Build the plugin check" ON)
if(AUDIO_SHELL_CHECK AND APP_IS_PLUGIN)
    juce_add_gui_app(audio_shell_check PRODUCT_NAME "audio-shell-check" BUNDLE_ID "xyz.tjrb.audio-shell.check")
    target_sources(audio_shell_check PRIVATE check/Check.cpp)
    target_compile_definitions(audio_shell_check PRIVATE
        JUCE_PLUGINHOST_VST3=1
        JUCE_PLUGINHOST_AU=$<BOOL:${APPLE}>
        JUCE_WEB_BROWSER=0
        JUCE_USE_CURL=0)
    target_link_libraries(audio_shell_check
        PRIVATE juce::juce_audio_processors juce::juce_audio_formats
        PUBLIC juce::juce_recommended_config_flags juce::juce_recommended_warning_flags)
    if(APPLE)
        # Where the window of an AU that has none of its own comes from (AUGenericView). JUCE links it for nobody.
        target_link_libraries(audio_shell_check PRIVATE "-framework CoreAudioKit")
    endif()
endif()
