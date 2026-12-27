"""Focus. A Focus a person made has an id of its own on their phone, so only Apple's are here."""
from pack import Pack, arg
from shortcut import text

MODES = {'Do Not Disturb': 'com.apple.donotdisturb.mode.default', 'Personal': 'com.apple.focus.personal-time', 'Work': 'com.apple.focus.work', 'Sleep': 'com.apple.sleep.sleep-mode'}


def make(only):
    p = Pack('focus', 'Focus', 'Focus on, off and which', only)

    @p.command('focus', 'read', 'The Focus that is on, or nothing.')
    def _():
        p.give_fields(focus=p.do('dnd.getfocus', 'Focus'))

    @p.command('focus.set', 'change', 'Turn a Focus on or off. One that is not set up on the phone cannot be turned on.', arg('mode', 'string', 'which Focus', values=list(MODES)),
               arg('state', 'string', 'on or off', values=['on', 'off']), arg('until', 'string', 'time it ends, such as 18:30, only with on', required=False))
    def _():
        for name, ident in MODES.items():
            mode = {'DisplayString': name, 'Identifier': ident}
            with p.if_(p.arg('mode'), 'is', name):
                with p.if_(p.arg('state'), 'is', 'off'):
                    p.do('dnd.set', Operation='Turn', Enabled=0, FocusModes=mode)
                with p.if_(p.arg('state'), 'is', 'on'):
                    with p.if_(p.arg('until'), 'has a value') as timed:
                        p.do('dnd.set', Operation='Turn', Enabled=1, AssertionType='Time', Time=text(p.date('until')), FocusModes=mode)
                        timed.otherwise()
                        p.do('dnd.set', Operation='Turn', Enabled=1, AssertionType='Turned Off', FocusModes=mode)
        p.give_fields(focus=p.do('dnd.getfocus', 'Focus'))
    return p
