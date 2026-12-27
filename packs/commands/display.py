"""The screen and the flashlight."""
from pack import Pack, arg
from shortcut import number


def make(only):
    p = Pack('display', 'Display', 'Brightness, dark mode and flashlight', only)

    @p.command('brightness', 'read', 'Screen brightness in percent.')
    def _():
        p.give_fields(level=number(p.percent(p.detail('Current Brightness'))))

    @p.command('brightness.set', 'change', 'Set the screen brightness.', arg('level', 'number', 'percent', min=0, max=100))
    def _():
        p.do('setbrightness', WFBrightness=p.fraction('level'))
        p.give_fields(level=number(p.percent(p.detail('Current Brightness'))))

    @p.command('appearance', 'change', 'Light or dark mode.', arg('style', 'string', 'light, dark or toggle', values=['light', 'dark', 'toggle']))
    def _():
        for style in 'light', 'dark':
            with p.if_(p.arg('style'), 'is', style):
                p.do('appearance', operation='set', style=style)
        with p.if_(p.arg('style'), 'is', 'toggle'):
            p.do('appearance', operation='toggle')
        p.give(p.detail('Current Appearance'))

    p.switch('night-shift', 'Night Shift.', p.setting('nightshift.set'))
    p.switch('true-tone', 'True Tone.', p.setting('truetone.set'))
    p.switch('always-on', 'Always On display.', p.setting('display.always-on.set'))

    @p.command('flashlight', 'change', 'Flashlight on or off.', arg('state', 'string', 'on or off', values=['on', 'off']),
               arg('level', 'number', 'percent when turning on, 100 if left out', required=False, min=1, max=100))
    def _():
        with p.if_(p.arg('state'), 'is', 'on'):
            level = p.do('math', 'Calculation Result', WFInput=p.number_or('level', 100), WFMathOperation='÷', WFMathOperand=100)
            p.do('flashlight', operation='set', state=True, WFFlashlightLevel=level)
        with p.if_(p.arg('state'), 'is', 'off'):
            p.do('flashlight', operation='set', state=False)
    return p
