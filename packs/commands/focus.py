"""Focus. A Focus a person made has an id of its own on their phone, so only Apple's are here."""
from pack import Pack, arg
from shortcut import text

QUIET = {'Do Not Disturb': 'com.apple.donotdisturb.mode.default'}         # on every phone
OTHERS = {'Personal': 'com.apple.focus.personal-time', 'Work': 'com.apple.focus.work', 'Sleep': 'com.apple.sleep.sleep-mode'}


def make(only):
    p = Pack('focus', 'Focus', 'Do Not Disturb and other Focuses', only)
    state = arg('state', 'string', 'on or off', values=['on', 'off'])
    until = arg('until', 'string', 'time it ends, such as 18:30, only with on', required=False)

    def switch(name, ident):
        mode = {'DisplayString': name, 'Identifier': ident}
        with p.if_(p.arg('state'), 'is', 'off'):
            p.do('dnd.set', Operation='Turn', Enabled=0, FocusModes=mode)
        with p.if_(p.arg('state'), 'is', 'on'):
            with p.if_(p.arg('until'), 'has a value') as timed:
                p.do('dnd.set', Operation='Turn', Enabled=1, AssertionType='Time', Time=text(p.date('until')), FocusModes=mode)
                timed.otherwise()
                p.do('dnd.set', Operation='Turn', Enabled=1, AssertionType='Turned Off', FocusModes=mode)

    def now():
        p.give_fields(focus=p.do('dnd.getfocus', 'Focus'))

    @p.command('focus', 'read', 'The Focus that is on. Empty when none is.')
    def _():
        now()

    @p.command('do-not-disturb', 'change', 'Turn Do Not Disturb on or off.', state, until)
    def _():
        switch(*next(iter(QUIET.items())))
        now()

    @p.command('focus.set', 'change', 'Turn a Focus on or off. It must be set up on the phone, or nothing comes back.', arg('mode', 'string', 'which Focus', values=list(OTHERS)), state, until)
    def _():
        for name, ident in OTHERS.items():
            with p.if_(p.arg('mode'), 'is', name):
                switch(name, ident)
        now()
    return p
