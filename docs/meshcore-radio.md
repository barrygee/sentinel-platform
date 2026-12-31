# Connecting a MeshCore radio

COMMS can show the MeshCore mesh your own companion radio hears: nodes on the map, packets as they arrive, and the messages your radio can read. It can also send messages through the radio, once you turn that on. Nothing is ever sent on its own.

## Before you start

- Flash the radio with MeshCore's **companion** firmware: the Bluetooth kind for a wireless connection.
- Put the radio within Bluetooth range of the computer **Sentinel runs on**, not the one you view it from.
- **Disconnect it from your phone.** A radio talks to one app at a time, and doesn't show up in a scan while something else holds it.

## Add the radio

1. Open **Settings › COMMS › MESHCORE › Companion Radio** and click **+ ADD A COMPANION RADIO**.
2. Leave **Connection** on **BLUETOOTH**, click **SCAN** and choose your radio.
3. On Linux, type the radio's **PIN**: six digits, on its screen. A radio without a screen often uses 123456.
4. Click **APPLY CHANGES**. The line under the radio's name says when it is connected.

## Check the radio's battery

Once the radio is connected, the line under its name in **Settings › COMMS › MESHCORE › Companion Radio** gives its battery. Click the pencil beside it for its storage, model, firmware, how long it has been running and the radio noise around it. Sentinel asks the radio for these every five minutes, and nothing is transmitted. The percentage is worked out from the voltage, so it is only a guide, and reads high while the radio is charging. What a radio doesn't report is left out.

## Rename the radio

With [transmit on](#transmit-messages) and the radio connected:

1. Open **Settings › COMMS › MESHCORE › Companion Radio** and click the pencil beside the radio.
2. Change its **Name**, up to 31 characters (accents and emoji count as more than one), and click **SAVE NAME TO RADIO**.

The radio keeps the name, and saving it transmits nothing. Others see it when the radio next sends an advert, and on the channel messages you transmit from then on. A Bluetooth scan may show the old name until the radio restarts.

## Set your radios' locations

The map shows a radio where the radio itself says it is; Sentinel's own location isn't used. Set it in the MeshCore app, or in Sentinel once [transmit is on](#transmit-messages):

1. Open **Settings › COMMS › MESHCORE › Companion Radio** and click the pencil beside the radio.
2. Type its **Latitude** and **Longitude** in degrees, with south and west negative, and click **SAVE LOCATION TO RADIO**. **CLEAR LOCATION** clears them.

These fields work only while that radio is connected, over Bluetooth, USB or your network. Sentinel connects to one radio at a time. The ones you used before are listed below it with their last known locations: connect one again to change its location, or remove it from the list with its ✕.

The radio keeps the location, and saving it transmits nothing. If the radio is set to share its location, others see it when the radio next sends an advert; its settings say whether it is. A radio with GPS turned on may replace what you type.

## On a Mac

macOS asks two things, both in windows on the computer Sentinel runs on:

1. **Whether Python may use Bluetooth**, on the first scan. Sentinel runs in Python, so allow it, then scan again. To change it later: **System Settings › Privacy & Security › Bluetooth**.
2. **The radio's PIN**, the first time it connects. That is why Settings has no PIN field on a Mac.

Bluetooth works in the installed Sentinel (`./install.sh`). Started from a terminal or another app, Sentinel can use Bluetooth only if macOS allows that app to.

## On Linux

Sentinel uses BlueZ, so its `bluetooth` service must be running. If scanning is refused, let the service account use Bluetooth, then restart Sentinel:

```bash
sudo usermod -aG bluetooth sentinel
```

```bash
sudo sentinel restart
```

## USB or your network instead

- **USB** needs the firmware's USB kind, and the device's name: such as `/dev/ttyUSB0` or `/dev/ttyACM0` on Linux, or `/dev/cu.usbmodem…` on a Mac.
- **NETWORK** is for a radio with MeshCore's Wi-Fi companion firmware: its address, and its port (5000 unless you changed it).

On Linux the main app sees no devices, on purpose. To let it use a USB radio, run `sudo systemctl edit sentinel-app.service`, add the lines below, and restart Sentinel:

```ini
[Service]
PrivateDevices=no
DevicePolicy=closed
DeviceAllow=char-ttyUSB rw
DeviceAllow=char-ttyACM rw
SupplementaryGroups=dialout
```

## History

Sentinel keeps the packets, links and messages it hears for 24 hours. Change that in **Settings › COMMS › MESHCORE**:

- **Mesh History** is how long to keep them, and so how far back the packet list goes: from 1 minute to 14 days. Nodes are always kept for at least 14 days. A message you transmit is kept for at least an hour, because the [limit on transmitting time](#transmit-messages) is worked out from it.
- **Mesh Nodes On The Map** is how long a repeater, companion or other node stays on the map after it was last heard, from 1 minute to 14 days. It starts at an hour. Your own radios always stay, and so does a node you have clicked, while the packet list is for it. The node list still has the others, and one is back on the map as soon as it is heard again.
- **Mesh Traffic Shown** is **RETAINED** to see all of that, or **LIVE ONLY** to see just the packets heard since you opened the page, without the lines between nodes. Everything is recorded either way, so you can change back later.
- **Mesh Links** draws a line between nodes that packets have passed between: the thicker, the more packets. The lines need retained traffic, so **LIVE ONLY** hides them.
- **Mesh Uncertain Hops** draws the dashed steps in a packet's path: a best guess, or a step still to come. A solid step is one the packet made.
- A faded node hasn't been heard for 24 hours.
- Sentinel's own locations, yours and your other hosts', aren't on this map. They are on every other one.
- **Mesh Label Fields** chooses what each node's label on the map shows: its symbol and name to begin with, and its role, when it was last heard, the start of its key and its position if you want them. Labels show from zoom 9; further out there are only the dots, and the label of a node you point at or click.

## The lists beside the map

Choosing **MESHCORE** in the left menu opens **All Traffic**, the packets, in the panel beside it. Under it are your messages, in the [chat](#the-chat), and then **Nodes**. Click the open one again, or **MESHCORE**, to close it. The key button, under **Map layers** in the right-hand menu, opens what the colours and symbols mean, and the mesh's figures, at the top right of the map. It stays open while you use the map, until you click it again or press Escape.

**All Traffic** lists every packet heard, newest first: when, what it is, who sent it, how many hops it made and how many heard it. At the end of the list, **Show older packets** goes further back, as far as **Mesh History** keeps them.

**Nodes** lists every node heard, by name, with its role and when it was last active, also those that are no longer on the map. Open one for its position, its key, and buttons that list its packets or show it on the map.

The search and the filter button beside it narrow the packets, in the list and on the map, by name, channel, message, node or type.

- **Click a repeater, companion or other node on the map** to open **All Traffic** with only the packets it sent, passed on or received. Each one says which. While the list is for one node, the map draws only its traffic too. To go back to the list you were on, click the arrow beside the node's name, or the node on the map again.
- **Messages you transmit** show as rings spreading from your radio, if its location is set. A channel message is also listed as **Transmitted**.
- **The way a channel message went** is drawn each time your radio or an MQTT broker hears a repeater pass it on, usually within a few seconds. Each step fades just after it is made, as with any other packet. If nobody is heard passing the message on, you see only the rings: it may still have gone further, as your radio can't tell. Part of a route is dashed where it passes a repeater that isn't known, or has no location. A direct message usually shows only the rings, because the radio doesn't say which packet it sent.
- **Click a packet** to draw its path on the map and see its details: each step it took, with the node's name, role, key and position, and how well it was heard at the end. Each heading opens and closes, and stays that way for the next packet. **Decoded payload** has what the packet says, such as a channel message's whole text or a node's advert, and says so when it is encrypted. A packet often gives only the first part of a node's key, so a step marked ⚠ is a best guess or isn't known.
- **Replay on map**, in a packet's details, draws its whole way on the map again, step by step. Every step stays on the map until the last is made, then they fade together. It works when at least two places on the packet's path are known.

## Zoom in on an area

Draw an area of the MESHCORE map to see it closer up in a window of its own, with the same live traffic. A packet that only crosses the area shows too. A phone's screen has no room for it.

1. Click **Zoom in on area** under **Map layers** in the right-hand menu, or right-click the map and choose **ZOOM IN ON AREA**.
2. Drag across the area, or click two opposite corners. Enter takes the middle of the map, and Escape gives up.

- **Move the window** from the map's top right, where it opens, to anywhere over it by dragging its black frame, and **resize it** by dragging any side or corner. From the keyboard, the arrow keys move it once its frame is selected, and Shift with an arrow key resizes it. While the key is open, it moves aside.
- **Pan and zoom the map in it** as you like. The dashed square button outlines what it covers on the main map, or hides the outline.
- Drawing another area replaces the first. The area is remembered in this browser until you close the window.

## The chat

**Channels** and **Direct Messages**, under **MESHCORE** in the left menu, open your messages in the panel beside it. Click the open one again, or **MESHCORE**, to close it. In the lists, the number on a conversation is how many of its messages this browser hasn't shown you yet.

- Choose a channel or a person to read their messages, and use the arrow beside the name to go back to the list. A line marked **New** shows where you left off.
- **Jump to latest** appears while you are reading further up.
- **Click a message** to see [the way it took](#the-way-a-message-took).
- On a phone, or in a narrow window, the chat takes the map's place until you close it. Open the left menu with the button in the footer.

### Favourites and order

- **Click the star** beside a channel or person to keep it at the top of its list. Click it again to take it out of your favourites.
- **Click the two arrows** at the end of the search bar to change the order: drag a row by its handle, or use its up and down arrows. Click them again when you have finished. Favourites stay above the rest.
- People who aren't favourites can't be moved. They stay in order of their latest message, so you don't miss a new one.

Every browser shows the same favourites and order.

### The way a message took

Click a message, sent or received, to see which repeaters passed it on and to draw its way on the map, where their positions are known. The map zooms in if the way is too short to make out. **Replay on map** draws it once more. Click the message again, or **Hide path**, to close it. On a phone the chat covers the map, so you see only the list of repeaters until you tap **Replay on map**, which shows you the map.

- **For a message you sent**, it shows only the repeaters your radio, or an MQTT broker, heard passing it on. The message may have gone further.
- **A direct message has no route** if Sentinel wasn't connected to the radio when it arrived, or can't tell for certain which packet it was in.
- Routes are kept as long as **Mesh History** keeps packets.

## In the config file

Every mesh setting is in `sentinel_config.json` too, under `comms`. A change you save in Settings is written to the file, and an edit you save in the file, or in **Settings › App Settings › Sentinel Settings File**, is applied within a couple of seconds.

- `meshScopes` lists the scopes, and `meshChannelScopes` says which one each channel uses. To add one by hand, give the channel's name and the scope: `{"channel": "Public", "scope": "uk"}`.
- `meshRadios` has each radio's `latitude`, `longitude` and `defaultScope`. An edit for a radio that isn't connected waits until it next connects. Taking a radio out takes it off the list.

Edits to the config don't ask for the transmit login. Passwords, the radio's PIN and that login are never written to the file, because any page on your network can read the settings.

## Transmit messages

Transmit is off until you set a username and password.

1. Open **Settings › COMMS › MESHCORE › Transmit**, type a **Username** and a **Password** of at least 8 characters, and click **TURN ON TRANSMIT**. There are no default ones. The browser you set them from can now transmit.
2. In **COMMS › MESHCORE**, click **Channels** or **Direct Messages** in the left menu and choose a channel or contact. Channels are the ones set up on your radio; add more in the MeshCore app. To write to someone new, click **New message** or **Add contact** in **Direct Messages**. To answer someone on a channel, click the arrow on their message.
3. Write the message and click **Send**.

Any other browser asks you to sign in once, then can transmit from then on. Changing the password signs out every browser but the one you change it from: do that if you lose a device. The login is only for transmitting. Without it, anyone on your network could transmit from your radio.

### Direct messages

A MeshCore radio can only write to, and read messages from, the people in its contacts, and the same goes for theirs. So both of you need the other:

- **Them in yours:** sending someone a message adds them to your radio's contacts. **New message** lists everyone Sentinel has heard an advert from. For someone it hasn't heard, click **Add contact** and paste their public key. That transmits nothing.
- **You in theirs:** click **Advert** in **Direct Messages**. Your radio tells everyone in reach who it is, once. You can do this every 10 minutes at most, as every repeater passes it on. Some people's radios only add new contacts by hand.

A message from someone who isn't in your contacts can't be read by your radio, so it doesn't appear.

What it says under your message:

| Shown                         | Meaning                                                                                  |
| ----------------------------- | ---------------------------------------------------------------------------------------- |
| Delivered                     | The person's radio confirmed it.                                                         |
| Sent, not confirmed           | No confirmation yet. Nothing is repeated by itself, so send it again if you need to.     |
| Sent, passed on by a repeater | A channel message that a repeater was heard repeating. Nobody confirms channel messages. |
| May not have been sent        | The radio didn't answer.                                                                 |
| Not sent                      | The radio refused it, or the connection was lost first.                                  |

- **The password and messages cross your network.** Open Sentinel over [HTTPS](https.md) so nobody else on it can read them.
- **Forgotten username or password:** run `sentinel reset-transmit-login` on the computer Sentinel runs on (with `sudo` on Linux), then set new ones. After five wrong tries, nobody can sign in for 5 minutes; browsers already signed in can still transmit.
- **Who can read a message:** everyone with the channel's key, and anyone at all on **Public**. Direct messages are encrypted for the one person.

### Scopes

A repeater can be set to pass on only the messages of certain MeshCore regions. A **scope** is the name of one, so a channel's messages may need the right scope to travel further than the first repeater. Ask whoever runs your local repeaters which they use.

1. Open **Settings › COMMS › MESHCORE › Channels & Scopes**. Sign in if it asks, then type the scope's name, with or without its `#`, and click **Add**. Scopes are always saved in lower case.
2. Choose one for each channel, under **Channels** in the same place or at the top of the channel in **COMMS › MESHCORE › Channels**, where **Add a scope…** adds one and chooses it. It is saved at once, for every browser.
3. Under **Radio's own setting**, choose the scope the radio falls back on, or **None**. The radio keeps this one itself, so the MeshCore app shows it too.

**The radio's own setting** leaves a channel to that default. Direct messages always use it. If the radio's firmware is too old for scopes, a message that needs one isn't transmitted, and Sentinel says so. A scope that a channel uses can't be removed until the channel has another. Private regions, whose names start with `$`, aren't supported.

### Transmitting time

Licence-exempt bands limit how much of the time a radio may transmit: in the UK, 10% of the time on 869.4 to 869.65 MHz, where MeshCore works, with up to 500 mW radiated power ([Ofcom IR 2030](https://www.ofcom.org.uk/siteassets/resources/documents/spectrum/interface-requirements/ir-2030.pdf)). Sentinel estimates each message's time on air and stops at half the limit in any hour, because the radio also transmits by itself. On a frequency it doesn't know, it uses a 1% limit.

Sentinel doesn't change the radio's frequency or power. Keeping those within the law, antenna gain included, is up to you.

## Sharing the radio with your phone

- **Status › DISABLED** lets go of the radio, so your phone can connect. Set it back to **ENABLED** afterwards.
- **Messages › READ** takes waiting messages off the radio to show them in Sentinel, so your phone won't get them. **LEAVE** keeps them for your phone. Channel messages can still appear, as Sentinel reads the packets themselves.
