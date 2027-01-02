#!/usr/bin/env bash
# Install Sentinel on this machine from this checkout (ADR 0009).
#
# An app that mounts this repo as its `sentinel/` submodule has an install.sh of
# its own (scripts/install/app-install.sh) that runs this one. Its settings,
# data, logs and venv then go in the app's folder, and its command and services
# take the name in its sentinel-app.json: below, read `sentinel-air` for
# `sentinel`. The builds, uv and Python stay in this checkout's .native.
#
# Run it as your own user from the checkout; it asks for sudo only for the
# steps that need root. It does, in order:
#
#   1. checks the machine: Linux (x86_64 or arm64) or macOS on Apple Silicon;
#   2. puts uv (pinned in scripts/install/decoders/pins.env) in .native/uv, and
#      a Python 3.12 in .native/python, both inside the checkout, so nothing
#      the services run lives in a home folder other accounts can't enter;
#   3. syncs the venv: uv sync --frozen --no-dev --group decoders;
#   4. builds librtlsdr, pmtiles and the decoders you choose into .native
#      (scripts/install/decoders/). An app builds only decoders its manifest
#      lists;
#   5. on Linux: the `sentinel` user, the plugdev group, librtlsdr's udev rule,
#      the DVB driver blacklist, unlimited usbfs memory and, if asked, the
#      polkit rules for --polkit and --hotspot (each step needs sudo);
#   6. writes /usr/local/bin/sentinel, a shim that runs this checkout's command;
#   7. runs `sentinel install`, which writes the folders, sentinel.env, the
#      credentials and the service units, and starts everything. They all
#      stay in this checkout (sentinel.env, data/, logs/ on macOS); an older
#      install's data is moved in from /var/lib/sentinel or ~/Library.
#
# One SDR Manager serves the whole machine. An app that uses no radio, or that
# finds another app already running it, installs none and skips what only it
# needs: librtlsdr, the USB rules and --hotspot.
#
# Running it again is safe: anything already at its pinned version is skipped.
# `sentinel update` pulls the checkout and runs it again with the options it
# was last given (saved in .native/install-options).
#
# Usage: ./install.sh [options]
#   --decoders LIST        the decoders to build and switch on, comma-separated:
#                          aprs, ais, adsb, voice, all (aprs,ais,adsb) or none.
#                          Without it you are asked on a terminal; otherwise
#                          it is all. An app has only the decoders in its
#                          manifest, and all means those. voice compiles the patent-encumbered
#                          mbelib (scripts/install/decoders/build-dsd-fme.sh),
#                          so only naming it builds it
#   --yes                  ask nothing: take the defaults
#   --hotspot              Linux: let SDR Manager run a Wi-Fi hotspot (a polkit
#                          rule for NetworkManager, and the setting turned on)
#   --user NAME            Linux account the services run as (default sentinel)
#   --polkit[=GROUP]       Linux: let members of GROUP (default sentinel-admin,
#                          which you are added to) start, stop and restart the
#                          Sentinel units with systemctl, without sudo
#   --no-system            Linux: skip step 5 (you set up the user and USB)
#   --no-shim              skip step 6
#   --no-service           skip step 7 (run `sentinel install` yourself later)
#   --skip-prerequisites   install no apt or Homebrew packages
#   --force                rebuild every decoder program even if it is current
#   --reuse-options        use the options saved by the last run (what
#                          `sentinel update` passes); other options are refused
#   -h, --help             show this help
set -euo pipefail

checkout="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
decoder_scripts="$checkout/scripts/install/decoders"

# Shared with the decoder build scripts: platform detection, run_as_root,
# downloads checked by SHA-256 and apt/brew prerequisites. It also reads
# pins.env, which pins uv as well as the decoders.
# shellcheck source=scripts/install/decoders/common.sh
. "$decoder_scripts/common.sh"

# Every native path is fixed under the checkout: the service units look for
# the programs in <checkout>/.native/bin (ServiceLayout.native_binaries), so
# SENTINEL_NATIVE_PREFIX must not move them.
native_prefix="$checkout/.native"
uv_directory="$native_prefix/uv"
uv_program="$uv_directory/uv"
python_directory="$native_prefix/python"
saved_options_file="$native_prefix/install-options"
# What load_install_facts learns from the app's manifest.
app_root=""
virtual_environment=""
command_name=""
former_command_names=()
app_title=""
app_decoder_kinds=()
runs_sdr_manager=1
shared_sdr_manager=""
other_folder_refusal=""
sentinel_program=""
shim_path=""
typed_command=""
python_program=""
# What every file this script writes says about itself; the shim's line also
# marks it as ours, so the script never overwrites another `sentinel` program.
generated_by="Written by Sentinel's install.sh"
shim_marker="# $generated_by"

all_decoder_kinds=(aprs ais adsb voice)
requested_decoders=""
decoder_kinds=()
decoders_given=0
assume_defaults=0
reusing_options=0
hotspot=0
# Builds that failed but don't stop the install; their decoders stay off.
failed_builds=()
hotspot_setting=SDR_MANAGER_LOCAL_HOTSPOT_CONTROL_ENABLED
service_user=sentinel
polkit_group=""
set_up_system=1
write_shim=1
install_service=1
saved_options=()

show_help() {
    awk 'NR > 1 && /^#/ { sub(/^# ?/, ""); print; next } NR > 1 { exit }' "$0"
}

# A user or group name systemd and polkit can take as is (the same pattern as
# ServiceLayout's).
is_account_name() {
    [[ "$1" =~ ^[a-z_][a-z0-9_-]{0,31}$ ]]
}

is_chosen() {
    local wanted="$1" decoder_kind
    for decoder_kind in ${decoder_kinds[@]+"${decoder_kinds[@]}"}; do
        [[ "$decoder_kind" == "$wanted" ]] && return 0
    done
    return 1
}

add_decoder_kind() {
    is_chosen "$1" || decoder_kinds+=("$1")
}

# Whether the app can use this decoder (its manifest lists it).
app_has_decoder() {
    [[ " ${app_decoder_kinds[*]-} " == *" $1 "* ]]
}

# Every decoder the app can use except voice, which is only ever built by name.
choose_default_decoders() {
    local decoder_kind
    for decoder_kind in ${app_decoder_kinds[@]+"${app_decoder_kinds[@]}"}; do
        [[ "$decoder_kind" == voice ]] || add_decoder_kind "$decoder_kind"
    done
}

# Refuse a --decoders list with an unknown name, before anything is downloaded.
check_decoder_names() {
    local requested=() entry
    IFS=, read -r -a requested <<<"$1"
    for entry in ${requested[@]+"${requested[@]}"}; do
        case "$entry" in
            "" | aprs | ais | adsb | voice | all | none) ;;
            *) fail_build "unknown decoder: $entry (choose from: ${all_decoder_kinds[*]}, all, none)" ;;
        esac
    done
}

# Fill decoder_kinds from a comma-separated list of names already checked.
choose_decoder_kinds() {
    local requested=() entry
    IFS=, read -r -a requested <<<"$1"
    for entry in ${requested[@]+"${requested[@]}"}; do
        case "$entry" in
            "" | none) ;;
            all) choose_default_decoders ;;
            *)
                if app_has_decoder "$entry"; then
                    add_decoder_kind "$entry"
                elif ((reusing_options)); then
                    # The app dropped it since the options were saved; the update must still go through.
                    echo "note: $app_title no longer uses the $entry decoder, so it is not built" >&2
                else
                    fail_build "$app_title has no $entry decoder (it has: ${app_decoder_kinds[*]-none})"
                fi
                ;;
        esac
    done
}

# A yes/no question on the terminal; Enter takes the default.
ask() {
    local question="$1" default="$2" answer prompt="[y/N]"
    [[ "$default" == yes ]] && prompt="[Y/n]"
    read -r -p "$question $prompt " answer || answer=""
    answer="$(printf '%s' "$answer" | tr '[:upper:]' '[:lower:]')"
    [[ -z "$answer" ]] && answer="$default"
    [[ "$answer" == y || "$answer" == yes ]]
}

# Ask whether to build one decoder.
ask_about_decoder() {
    case "$1" in
        aprs) ask "  APRS (Comms: amateur radio positions, with Direwolf)?" yes ;;
        ais) ask "  AIS (Sea: ships off grid, with Direwolf)?" yes ;;
        adsb) ask "  ADS-B (Air: aircraft, with readsb)?" yes ;;
        voice)
            echo "  Voice (DMR, P25, NXDN with dsd-fme) compiles mbelib, whose AMBE/IMBE vocoders are"
            echo "  patent-encumbered and \"for educational purposes only\" upstream. Building it is your decision."
            ask "  Voice?" no
            ;;
    esac
}

# Settle which decoders to build, and save the choice so `sentinel update`
# builds the same ones without asking.
resolve_decoders() {
    local saved_list decoder_kind
    if ((decoders_given)); then
        choose_decoder_kinds "$requested_decoders"
    elif ((assume_defaults)) || [[ ! -t 0 ]]; then
        choose_default_decoders
    elif ((${#app_decoder_kinds[@]} > 0)); then
        echo "Decoders turn a dongle's signal into data. Which should be built and switched on?"
        for decoder_kind in "${app_decoder_kinds[@]}"; do
            ask_about_decoder "$decoder_kind" && add_decoder_kind "$decoder_kind"
        done
    fi
    if ((${#decoder_kinds[@]} == 0)); then
        saved_list=none
    else
        saved_list="$(IFS=,; printf '%s' "${decoder_kinds[*]}")"
    fi
    saved_options+=(--decoders "$saved_list")
}

# Read the options into the settings above. Every option except --force,
# --yes and --reuse-options is also kept in saved_options, for `sentinel
# update`; --decoders is added once the choice is settled (resolve_decoders).
parse_install_options() {
    while (($# > 0)); do
        case "$1" in
            --decoders)
                (($# >= 2)) || fail_build "--decoders needs a list (e.g. aprs,adsb)"
                requested_decoders="$2"
                check_decoder_names "$requested_decoders"
                decoders_given=1
                shift 2
                ;;
            --decoders=*)
                requested_decoders="${1#--decoders=}"
                check_decoder_names "$requested_decoders"
                decoders_given=1
                shift
                ;;
            --yes)
                assume_defaults=1
                shift
                ;;
            --hotspot)
                hotspot=1
                saved_options+=("$1")
                shift
                ;;
            --user)
                (($# >= 2)) || fail_build "--user needs a name"
                service_user="$2"
                saved_options+=("$1" "$2")
                shift 2
                ;;
            --user=*)
                service_user="${1#--user=}"
                saved_options+=("$1")
                shift
                ;;
            --polkit)
                polkit_group=sentinel-admin
                saved_options+=("$1")
                shift
                ;;
            --polkit=*)
                polkit_group="${1#--polkit=}"
                saved_options+=("$1")
                shift
                ;;
            --no-system)
                set_up_system=0
                saved_options+=("$1")
                shift
                ;;
            --no-shim)
                write_shim=0
                saved_options+=("$1")
                shift
                ;;
            --no-service)
                install_service=0
                saved_options+=("$1")
                shift
                ;;
            --skip-prerequisites)
                skip_prerequisites=1
                saved_options+=("$1")
                shift
                ;;
            --force)
                force_rebuild=1
                shift
                ;;
            --reuse-options)
                fail_build "--reuse-options must be the only option"
                ;;
            -h | --help)
                show_help
                exit 0
                ;;
            *)
                fail_build "unknown option: $1 (try --help)"
                ;;
        esac
    done
    is_account_name "$service_user" || fail_build "--user $service_user is not a plain account name"
    if [[ -n "$polkit_group" ]]; then
        is_account_name "$polkit_group" || fail_build "--polkit=$polkit_group is not a plain group name"
    fi
}

# The options the last run saved, one per line (so a value may hold spaces).
read_saved_options() {
    local saved_option
    [[ -f "$saved_options_file" ]] \
        || fail_build "no saved options in $saved_options_file: run ./install.sh with your options once"
    reused_options=()
    while IFS= read -r saved_option || [[ -n "$saved_option" ]]; do
        reused_options+=("$saved_option")
    done <"$saved_options_file"
}

save_options() {
    mkdir -p "$native_prefix"
    if ((${#saved_options[@]} == 0)); then
        : >"$saved_options_file"
    else
        printf '%s\n' "${saved_options[@]}" >"$saved_options_file"
    fi
}

# Root may run it only on a checkout root owns: otherwise uv, the venv and the
# builds would leave root-owned files in the user's checkout, and the next
# run (or `sentinel update`) as that user would fail on them.
refuse_root_on_a_user_checkout() {
    local checkout_owner
    ((EUID == 0)) || return 0
    checkout_owner="$(stat -c %u "$checkout" 2>/dev/null || stat -f %u "$checkout")"
    ((checkout_owner == 0)) \
        || fail_build "run ./install.sh as the checkout's owner, not with sudo: it asks for sudo when it needs it"
}

# The services run as another account on Linux, which must be able to enter
# every folder down to the checkout (its code, venv and Python are all inside).
# Debian 13 and newer Raspberry Pi OS make home folders 0700 by default.
check_checkout_is_reachable() {
    local folder="$checkout"
    [[ "$platform_os" == linux ]] || return 0
    while [[ "$folder" != / ]]; do
        if [[ ! "$(stat -c %A "$folder")" =~ x$ ]]; then
            fail_build "the $service_user account can't reach $checkout: $folder is closed to other users.
Run: sudo chmod o+x $folder   (lets others pass through it, not list it)
or move the checkout somewhere like /opt/sentinel, then run ./install.sh again."
        fi
        folder="$(dirname "$folder")"
    done
}

# uv at the pinned version in .native/uv, from GitHub's release, checked by
# SHA-256.
install_uv() {
    local release_asset expected_digest
    if [[ -x "$uv_program" && "$("$uv_program" --version 2>/dev/null)" == "uv $UV_VERSION"* ]]; then
        report_step "uv $UV_VERSION is already in $uv_directory"
        return 0
    fi
    case "$platform_os-$platform_arch" in
        linux-x86_64)
            release_asset=uv-x86_64-unknown-linux-gnu.tar.gz
            expected_digest="$UV_LINUX_X86_64_SHA256"
            ;;
        linux-arm64)
            release_asset=uv-aarch64-unknown-linux-gnu.tar.gz
            expected_digest="$UV_LINUX_ARM64_SHA256"
            ;;
        darwin-arm64)
            release_asset=uv-aarch64-apple-darwin.tar.gz
            expected_digest="$UV_DARWIN_ARM64_SHA256"
            ;;
    esac
    install_build_prerequisites ca-certificates curl --
    report_step "fetching uv $UV_VERSION"
    download_file "https://github.com/astral-sh/uv/releases/download/$UV_VERSION/$release_asset" \
        "$scratch_directory/$release_asset"
    verify_sha256 "$scratch_directory/$release_asset" "$expected_digest"
    mkdir -p "$uv_directory"
    # The tarball holds one folder, uv-<target>/, with uv and uvx in it.
    tar -xzf "$scratch_directory/$release_asset" -C "$uv_directory" --strip-components=1
}

# Python 3.12 in .native/python.
install_python() {
    local python_version
    python_version="$(tr -d '[:space:]' <"$checkout/backend/.python-version")"
    # uv keeps its Pythons in the user's home by default (~/.local/share/uv),
    # which the sentinel account can't enter when the home folder is 0700: the
    # units then fail with 203/EXEC. Inside the checkout it is reachable
    # whenever the checkout is.
    export UV_PYTHON_INSTALL_DIR="$python_directory"
    report_step "installing Python $python_version in $python_directory"
    # --no-bin: no python3.12 link in ~/.local/bin; nothing outside the
    # checkout runs it.
    "$uv_program" python install --managed-python --no-bin "$python_version"
    # --system: not the venv an earlier run made, which uv would find first when run from the app's folder.
    python_program="$("$uv_program" python find --managed-python --system "$python_version")"
    case "$python_program" in
        "$python_directory"/*) ;;
        *) fail_build "uv found Python at $python_program, outside $python_directory" ;;
    esac
}

# Learn which app this is from sentinel_app itself, the one place that works
# out the app root, names and whether this app runs the machine's SDR Manager.
# Its modules for this need only the standard library, so no venv yet.
load_install_facts() {
    local facts_file="$scratch_directory/install-facts" fact
    # -P: don't import from the folder install.sh was run in.
    PYTHONPATH="$checkout/services/app/backend" "$python_program" -P -m sentinel_app.install_facts >"$facts_file" \
        || fail_build "can't tell which app to install; see the error above"
    while IFS= read -r fact; do
        case "$fact" in
            app_root=*) app_root="${fact#*=}" ;;
            virtual_environment=*) virtual_environment="${fact#*=}" ;;
            command=*) command_name="${fact#*=}" ;;
            former_commands=*) read -r -a former_command_names <<<"${fact#*=}" ;;
            title=*) app_title="${fact#*=}" ;;
            decoders=*) read -r -a app_decoder_kinds <<<"${fact#*=}" ;;
            runs_sdr_manager=*) runs_sdr_manager="${fact#*=}" ;;
            shared_sdr_manager=*) shared_sdr_manager="${fact#*=}" ;;
            other_folder_refusal=*) other_folder_refusal="${fact#*=}" ;;
        esac
    done <"$facts_file"
    sentinel_program="$virtual_environment/bin/sentinel"
    shim_path="/usr/local/bin/$command_name"
    # What the closing messages tell the operator to type: without the shim, only the full path works.
    typed_command="$command_name"
    ((write_shim)) || printf -v typed_command '%q' "$sentinel_program"
    if [[ -n "$shared_sdr_manager" ]]; then
        report_step "$shared_sdr_manager already runs this machine's SDR Manager; $app_title will share it"
    fi
}

# Every copy of an app has the same service and command names, so installing a
# second one would take over the first's. Building only (--no-service --no-shim)
# touches neither, and is how a developer's checkout sits beside an install.
refuse_a_second_folder() {
    [[ -n "$other_folder_refusal" ]] || return 0
    ((install_service || write_shim)) || return 0
    fail_build "$other_folder_refusal (To only build the programs here, pass --no-service --no-shim.)"
}

# The venv, built on that Python: the app's own when one mounts this checkout,
# else the backend's.
sync_venv() {
    local project="$app_root" sync_options=(--frozen --no-dev)
    [[ "$app_root" == "$checkout" ]] && project="$checkout/backend"
    # An app with no decoders has no `decoders` group for uv to find.
    ((${#app_decoder_kinds[@]} > 0)) && sync_options+=(--group decoders)
    # Naming the interpreter makes uv rebuild a venv made on any other Python
    # (a developer's venv on ~/.local/share/uv's, say).
    report_step "syncing $virtual_environment (uv sync ${sync_options[*]})"
    "$uv_program" sync --project "$project" "${sync_options[@]}" --python "$python_program"
    [[ -x "$sentinel_program" ]] || fail_build "uv sync did not create $sentinel_program"
}

# The program a decoder kind runs.
decoder_program() {
    case "$1" in
        aprs | ais) echo direwolf ;;
        adsb) echo readsb ;;
        voice) echo dsd-fme ;;
    esac
}

has_failed() {
    local wanted="$1" program_name
    for program_name in ${failed_builds[@]+"${failed_builds[@]}"}; do
        [[ "$program_name" == "$wanted" ]] && return 0
    done
    return 1
}

# pmtiles (offline maps) is always built, and librtlsdr when this app runs SDR
# Manager; the install stops if either fails. A decoder's program that fails is
# reported at the end; the rest of Sentinel still installs.
build_decoder_programs() {
    local program_name build_script decoder_kind programs=(pmtiles)
    local build_options=(--prefix "$native_prefix")
    ((force_rebuild)) && build_options+=(--force)
    ((skip_prerequisites)) && build_options+=(--skip-prerequisites)
    ((runs_sdr_manager)) && programs+=(librtlsdr)
    for decoder_kind in ${decoder_kinds[@]+"${decoder_kinds[@]}"}; do
        program_name="$(decoder_program "$decoder_kind")"
        [[ " ${programs[*]} " == *" $program_name "* ]] || programs+=("$program_name")
    done
    for program_name in "${programs[@]}"; do
        case "$program_name" in
            pmtiles) build_script="$decoder_scripts/fetch-pmtiles.sh" ;;
            *) build_script="$decoder_scripts/build-$program_name.sh" ;;
        esac
        if "$build_script" "${build_options[@]}"; then
            continue
        fi
        case "$program_name" in
            librtlsdr | pmtiles) fail_build "$program_name failed to build; fix the error above and run ./install.sh again" ;;
            *) failed_builds+=("$program_name") ;;
        esac
    done
    # The ADS-B decoder serves readsb's output through socat. In a subshell,
    # because a failed package install would otherwise end the whole script.
    if is_chosen adsb; then
        (install_build_prerequisites socat -- socat) || failed_builds+=(socat)
    fi
}

# Whether everything the decoder runs was built (or installed).
decoder_is_ready() {
    has_failed "$(decoder_program "$1")" && return 1
    [[ "$1" == adsb ]] && has_failed socat && return 1
    return 0
}

# Write a root-owned file from standard input, mode 0644, in one step.
install_system_file() {
    local destination="$1" staged_file
    staged_file="$scratch_directory/$(basename "$destination")"
    cat >"$staged_file"
    run_as_root install -D -m 0644 "$staged_file" "$destination"
    report_step "wrote $destination"
}

create_service_account() {
    if ((runs_sdr_manager)) && ! getent group plugdev >/dev/null; then
        run_as_root groupadd --system plugdev
    fi
    if ! id -u "$service_user" >/dev/null 2>&1; then
        report_step "creating the system user $service_user"
        # No home of its own and no login: `sentinel install` makes the data
        # folder, data/, and gives it to this account. Every app here shares it.
        run_as_root useradd --system --user-group --home-dir "$app_root/data" --no-create-home \
            --shell /usr/sbin/nologin "$service_user"
    fi
    # SDR Manager's unit runs with SupplementaryGroups=plugdev, the group the
    # udev rule gives the dongles to.
    ((runs_sdr_manager)) || return 0
    run_as_root usermod --append --groups plugdev "$service_user"
}

install_udev_rule() {
    local rules_file="$native_prefix/share/sentinel/udev/rtl-sdr.rules"
    if [[ ! -f "$rules_file" ]]; then
        echo "warning: $rules_file is missing (librtlsdr was not built), so no udev rule was installed;" \
            "SDR Manager can't open the dongles until one gives the plugdev group access" >&2
        return 0
    fi
    install_system_file /etc/udev/rules.d/60-sentinel-rtl-sdr.rules <"$rules_file"
    # Best effort: a container or chroot has no udevd to tell.
    if command -v udevadm >/dev/null 2>&1; then
        run_as_root udevadm control --reload-rules || true
        run_as_root udevadm trigger --subsystem-match=usb --action=add || true
    fi
}

# Stop Linux claiming the dongle as a DVB-T TV tuner, so rtl_tcp can open it.
# librtlsdr is also built to detach the driver at runtime, as a fallback.
install_dvb_blacklist() {
    local module_name dvb_modules=(dvb_usb_rtl28xxu rtl2832_sdr rtl2832 rtl2830)
    {
        echo "# $generated_by: the DVB-T drivers that would claim an RTL-SDR dongle."
        for module_name in "${dvb_modules[@]}"; do
            echo "blacklist $module_name"
        done
    } | install_system_file /etc/modprobe.d/sentinel-rtl-sdr-blacklist.conf
    for module_name in "${dvb_modules[@]}"; do
        if [[ -d "/sys/module/$module_name" ]]; then
            run_as_root modprobe --remove "$module_name" 2>/dev/null \
                || echo "warning: $module_name is in use; unplug and replug the dongle, or reboot" >&2
        fi
    done
}

# The kernel's default 16 MB of USB buffer memory is too little for more than
# one dongle at full sample rate; 0 lifts the limit. usbcore is built into most
# kernels (so modprobe.d options don't reach it), hence tmpfiles.d, which
# writes the parameter at every boot.
install_usbfs_setting() {
    local tmpfiles_file=/etc/tmpfiles.d/sentinel-usbfs.conf
    {
        echo "# $generated_by: no limit on USB buffer memory, for several RTL-SDR dongles."
        echo "w /sys/module/usbcore/parameters/usbfs_memory_mb - - - - 0"
    } | install_system_file "$tmpfiles_file"
    # Best effort now (a container can't write /sys); the boot applies it anyway.
    if command -v systemd-tmpfiles >/dev/null 2>&1; then
        run_as_root systemd-tmpfiles --create "$tmpfiles_file" || true
    fi
}

# Optional: let a group start, stop and restart this app's units, and no other
# app's, with systemctl, without sudo. Nothing else: installing, uninstalling and every
# `sentinel` command that changes the services still need sudo.
install_polkit_rule() {
    local invoking_user="${SUDO_USER:-$(id -un)}"
    [[ -n "$polkit_group" ]] || return 0
    if [[ ! -d /etc/polkit-1 ]]; then
        echo "warning: polkit is not installed (no /etc/polkit-1), so --polkit did nothing" >&2
        return 0
    fi
    if ! getent group "$polkit_group" >/dev/null; then
        run_as_root groupadd --system "$polkit_group"
    fi
    if [[ "$invoking_user" != root ]]; then
        run_as_root usermod --append --groups "$polkit_group" "$invoking_user"
        report_step "added $invoking_user to $polkit_group (it takes effect at the next login)"
    fi
    install_system_file "/etc/polkit-1/rules.d/50-$command_name.rules" <<EOF
// $generated_by: members of $polkit_group may start, stop and restart the $command_name units.
polkit.addRule(function (action, subject) {
    if (action.id !== "org.freedesktop.systemd1.manage-units" || !subject.isInGroup("$polkit_group")) {
        return polkit.Result.NOT_HANDLED;
    }
    var unit = action.lookup("unit") || "";
    var verb = action.lookup("verb") || "";
    var isAppUnit = /^$command_name(\\.target|-(app|sdr-manager-local|decoder@[a-z]+)\\.service)\$/.test(unit);
    if (isAppUnit && ["start", "stop", "restart"].indexOf(verb) >= 0) {
        return polkit.Result.YES;
    }
    return polkit.Result.NOT_HANDLED;
});
EOF
}

# polkit 0.106 and later read JavaScript rules; older ones (Debian 11) read .pkla files.
polkit_reads_rules() {
    local version
    version="$(pkaction --version 2>/dev/null | awk '{ print $NF }')"
    [[ -z "$version" ]] && return 0
    [[ "$version" != 0.* ]] || [[ "${version#0.}" -ge 106 ]] 2>/dev/null
}

# --hotspot: let the service account drive NetworkManager, so SDR Manager can
# start and stop its Wi-Fi hotspot (nmcli, without sudo).
install_hotspot_rule() {
    local rules_file=/etc/polkit-1/rules.d/50-sentinel-networkmanager.rules
    local pkla_file=/etc/polkit-1/localauthority/50-local.d/sentinel-networkmanager.pkla
    ((hotspot)) || return 0
    if ! command -v nmcli >/dev/null 2>&1; then
        echo "warning: NetworkManager (nmcli) isn't installed, so the hotspot can't work until it is" >&2
    fi
    if [[ ! -d /etc/polkit-1 ]]; then
        echo "warning: polkit is not installed (no /etc/polkit-1), so --hotspot can't let $service_user use NetworkManager" >&2
        return 0
    fi
    if polkit_reads_rules; then
        install_system_file "$rules_file" <<EOF
// $generated_by: $service_user may drive NetworkManager, so SDR Manager can
// start and stop its Wi-Fi hotspot.
polkit.addRule(function (action, subject) {
    if (action.id.indexOf("org.freedesktop.NetworkManager.") === 0 && subject.user === "$service_user") {
        return polkit.Result.YES;
    }
    return polkit.Result.NOT_HANDLED;
});
EOF
    else
        install_system_file "$pkla_file" <<EOF
# $generated_by: $service_user may drive NetworkManager (SDR Manager's hotspot).
[Sentinel SDR Manager hotspot]
Identity=unix-user:$service_user
Action=org.freedesktop.NetworkManager.*
ResultAny=yes
ResultInactive=yes
ResultActive=yes
EOF
    fi
}

set_up_linux_system() {
    report_step "setting up the system (sudo)"
    create_service_account
    if ((runs_sdr_manager)); then
        install_udev_rule
        install_dvb_blacklist
        install_usbfs_setting
    fi
    install_polkit_rule
    install_hotspot_rule
}

# /usr/local/bin/<command> runs this install's command, so it works
# from any folder and under sudo (whose PATH leaves out the venv).
install_shim() {
    local shim_file="$scratch_directory/sentinel-shim" quoted_program
    if [[ -e "$shim_path" ]] && ! grep -qF "$shim_marker" "$shim_path"; then
        fail_build "$shim_path exists and is not a Sentinel shim; move it away, or pass --no-shim"
    fi
    printf -v quoted_program '%q' "$sentinel_program"
    cat >"$shim_file" <<EOF
#!/bin/sh
$shim_marker: runs the $command_name command of the install below.
exec $quoted_program "\$@"
EOF
    run_as_root install -d -m 0755 "$(dirname "$shim_path")"
    run_as_root install -m 0755 "$shim_file" "$shim_path"
    report_step "wrote $shim_path"
}

# A renamed app's old command, when it runs this install, and the polkit rule
# that named its old services. Another install's are left alone.
remove_former_commands() {
    local former_command former_shim former_rules quoted_program
    printf -v quoted_program '%q' "$sentinel_program"
    for former_command in ${former_command_names[@]+"${former_command_names[@]}"}; do
        former_shim="$(dirname "$shim_path")/$former_command"
        # No such file reads the same as another install's: nothing to remove.
        grep -qF "exec $quoted_program " "$former_shim" 2>/dev/null || continue
        run_as_root rm -f "$former_shim"
        report_step "removed $former_shim: the command is now $command_name"
        former_rules="/etc/polkit-1/rules.d/50-$former_command.rules"
        [[ "$platform_os" == linux ]] && run_as_root rm -f "$former_rules"
    done
    return 0
}

# `sentinel install` writes the units and (re)starts everything, so on an
# update this is also the restart that loads the new code.
install_services() {
    report_step "installing the services ($command_name install)"
    if [[ "$platform_os" == linux ]]; then
        run_as_root "$sentinel_program" install --user "$service_user"
    else
        "$sentinel_program" install
    fi
}

# --hotspot: turn SDR Manager's hotspot control on in sentinel.env, unless the
# file already says what it should be. Restarts the services when it changed.
enable_hotspot_setting() {
    local env_file
    env_file="$("$sentinel_program" config path)"
    if run_as_root grep -q "^$hotspot_setting=" "$env_file"; then
        return 0
    fi
    printf '\n# %s (--hotspot)\n%s=true\n' "$generated_by" "$hotspot_setting" | run_as_root tee -a "$env_file" >/dev/null
    report_step "turned the hotspot on in $env_file"
    run_as_root "$sentinel_program" restart
}

# Switch on the decoders chosen on this run whose programs built. Not on
# `sentinel update`, so a decoder switched off since stays off.
enable_chosen_decoders() {
    local decoder_kind
    for decoder_kind in ${decoder_kinds[@]+"${decoder_kinds[@]}"}; do
        decoder_is_ready "$decoder_kind" || continue
        if [[ "$platform_os" == linux ]]; then
            run_as_root "$sentinel_program" decoders enable "$decoder_kind" \
                || echo "warning: the $decoder_kind decoder could not be switched on; see the error above" >&2
        else
            "$sentinel_program" decoders enable "$decoder_kind" \
                || echo "warning: the $decoder_kind decoder could not be switched on; see the error above" >&2
        fi
    done
}

report_decoders() {
    local decoder_kind service_command="$typed_command"
    [[ "$platform_os" == linux ]] && service_command="sudo $typed_command"
    if ((${#failed_builds[@]} > 0)); then
        echo "Not built: ${failed_builds[*]}. Their decoders stay off; fix the errors above and run ./install.sh again."
    fi
    if ((${#app_decoder_kinds[@]} == 0)); then
        : # Nothing to choose.
    elif ((${#decoder_kinds[@]} == 0)); then
        echo "No decoders were chosen. Add them later with ./install.sh --decoders LIST (list every one you want)."
    elif ((!install_service)); then
        for decoder_kind in "${decoder_kinds[@]}"; do
            decoder_is_ready "$decoder_kind" || continue
            echo "Switch the $decoder_kind decoder on with: $service_command decoders enable $decoder_kind"
        done
    fi
    if ((hotspot)) && ((!install_service)); then
        echo "For the hotspot, add $hotspot_setting=true to sentinel.env ($service_command config edit)."
    fi
}

main() {
    if (($# == 1)) && [[ "$1" == --reuse-options ]]; then
        reusing_options=1
        read_saved_options
        parse_install_options ${reused_options[@]+"${reused_options[@]}"}
    else
        parse_install_options "$@"
    fi
    detect_platform
    if ((hotspot)) && [[ "$platform_os" != linux ]]; then
        fail_build "--hotspot is for Linux, where SDR Manager drives NetworkManager"
    fi
    refuse_root_on_a_user_checkout
    ((install_service)) && check_checkout_is_reachable
    make_scratch_directory

    install_uv
    install_python
    load_install_facts
    refuse_a_second_folder
    resolve_decoders
    save_options
    if ((hotspot)) && ((!runs_sdr_manager)); then
        echo "warning: $app_title doesn't run this machine's SDR Manager, so --hotspot does nothing here" >&2
        hotspot=0
    fi
    sync_venv
    build_decoder_programs
    if [[ "$platform_os" == linux ]] && ((set_up_system)); then
        set_up_linux_system
    fi
    ((write_shim)) && install_shim
    if ((install_service)); then
        install_services
        ((write_shim)) && remove_former_commands
        ((hotspot)) && enable_hotspot_setting
        ((reusing_options)) || enable_chosen_decoders
        echo
        echo "$app_title is installed. Check every part with: $typed_command doctor"
    else
        echo
        if [[ "$platform_os" == linux ]]; then
            echo "$app_title's programs are ready. Install the services with: sudo $typed_command install"
        else
            echo "$app_title's programs are ready. Install the services with: $typed_command install"
        fi
    fi
    report_decoders
}

main "$@"
