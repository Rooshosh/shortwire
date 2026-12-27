"""Pack: the phone itself."""
from pack import Pack, arg
from shortcut import number


def make(only):
    p = Pack('device', 'Device', 'Battery and device state', only)

    @p.command('battery', 'read', 'Battery level in percent, and whether the phone is charging')
    def _(p):
        p.give_fields(**{key: number(p.do('getbatterylevel', name, Subject=name)) for key, name in
                         {'level': 'Battery Level', 'charging': 'Is Charging', 'plugged_in': 'Is Connected to Charger'}.items()})
    return p
