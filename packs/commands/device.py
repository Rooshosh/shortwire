"""The phone itself: battery, state and a few settings."""
from pack import Pack, arg
from shortcut import number, truth

SHORTCUTS = 'com.apple.ShortcutsActions'


def make(only):
    p = Pack('device', 'Device', 'Battery, state and settings', only)

    def battery(subject):
        return p.do('getbatterylevel', subject, Subject=subject)

    @p.command('battery', 'read', 'Battery level in percent, and whether the phone is charging.')
    def _():
        p.give_fields(level=number(battery('Battery Level')), charging=truth(battery('Is Charging')), plugged_in=truth(battery('Is Connected to Charger')))

    @p.command('state', 'read', 'Battery, lock, screen, Focus, open app and what is playing, in one go.')
    def _():
        p.give_fields(
            battery=number(battery('Battery Level')), charging=truth(battery('Is Charging')), locked=truth(p.detail('Device Is Locked')),
            brightness=number(p.percent(p.detail('Current Brightness'))), volume=number(p.percent(p.detail('Current Volume'))),
            # Not light or dark mode: started by a notification, Shortcuts said "Light Mode" on a dark phone.
            focus=p.do('dnd.getfocus', 'Focus'), app=p.do('getcurrentapp', 'Current App'),
            playing=p.do('getcurrentsong', 'Current Song', Subject='Current Song'),
            orientation=p.intent(SHORTCUTS, 'GetOrientationAction', 'Orientation'))

    @p.command('locked', 'read', 'Whether the phone is locked.')
    def _():
        p.give_fields(locked=truth(p.detail('Device Is Locked')))

    @p.command('device-info', 'read', 'Name, model and iOS version of the phone.')
    def _():
        p.give_fields(name=p.detail('Device Name'), model=p.detail('Device Model'), ios=p.detail('System Version'), build=p.detail('System Build Number'),
                      width=number(p.detail('Screen Width')), height=number(p.detail('Screen Height')))

    @p.command('time', 'read', 'Date, time and offset from UTC on the phone.')
    def _():
        p.give(p.do('date', 'Date', WFDateActionMode='Current Date').iso())

    @p.command('ip-address', 'read', 'The local IP address of the phone.')
    def _():
        p.give(p.do('getipaddress', 'IP Address', WFIPAddressSourceOption='Local'))

    @p.command('network', 'read', 'Wi-Fi name and mobile network of the phone.')
    def _():
        wifi = p.do('getwifi', 'Network Details', WFNetworkDetailsNetwork='Wi-Fi', WFWiFiDetail='Network Name')
        mobile = {key: p.do('getwifi', 'Network Details', WFNetworkDetailsNetwork='Cellular', WFCellularDetail=name)
                  for key, name in {'carrier': 'Carrier Name', 'radio': 'Radio Technology', 'bars': 'Number of Signal Bars'}.items()}
        p.give_fields(wifi=wifi, **mobile)

    p.switch('low-power', 'Low Power Mode.', p.setting('lowpowermode.set'))
    p.switch('orientation-lock', 'Portrait orientation lock.', p.setting('orientationlock.set'))

    @p.command('vibrate', 'change', 'Vibrate once.', arg('pattern', 'string', 'which vibration', values=['Default', 'Click', 'Success', 'Failure', 'Retry', 'Start', 'Stop']))
    def _():
        p.do('vibrate', WFVibrateHapticType=p.arg('pattern'))
    return p
