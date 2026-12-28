"""Timers, alarms and the stopwatch in Apple's Clock app."""
from pack import Pack, arg
from shortcut import number, quantity, text, truth

CLOCK, ALARM = 'com.apple.mobiletimer', 'com.apple.mobiletimer-framework.MobileTimerIntents.'


def make(only):
    p = Pack('clock', 'Clock', 'Timers, alarms and stopwatch', only)

    def alarms():
        return p.intent(CLOCK, 'AlarmEntity', 'Alarms', _action=ALARM + 'MTGetAlarmsIntent', _title='Clock')

    @p.command('timer', 'change', 'Start a timer.', arg('minutes', 'number', 'how long', min=0.1, max=1439))
    def _():
        p.intent(CLOCK, 'INCreateTimerIntent', _action='is.workflow.actions.timer.start', _title='Clock', WFDuration=quantity(p.number('minutes'), 'min'))

    @p.command('timer.left', 'read', 'Seconds left on the timer.')
    def _():
        # Rounding makes a number of it. As text it follows the language of the phone, such as "5 398,483 sec".
        left = p.intent(CLOCK, 'GetCurrentTimerDetailsIntent', _title='Clock')
        p.give_fields(seconds=number(p.do('round', 'Rounded Number', WFInput=left)))

    for name, does, action in (('timer.pause', 'Pause the timer.', 'PauseTimerIntent'), ('timer.resume', 'Resume the timer.', 'ResumeTimerIntent'),
                               ('timer.cancel', 'Cancel the timer.', 'CancelTimerIntent'), ('stopwatch.start', 'Start the stopwatch.', 'StartStopwatchIntent'),
                               ('stopwatch.stop', 'Stop the stopwatch.', 'StopStopwatchIntent'), ('stopwatch.reset', 'Reset the stopwatch.', 'ResetStopwatchIntent')):
        @p.command(name, 'change', does)
        def _(action=action):
            p.intent(CLOCK, action, _title='Clock')

    @p.command('alarms', 'read', 'All alarms, with time and whether each is on.')
    def _():
        p.give_list(alarms(), lambda a: {'time': a.prop('Time', 'dateComponents'), 'on': truth(a.prop('Is Enabled', 'enabled')), 'label': a.prop('Label', 'label'),
                                         'repeats': a.prop('Repeat Days', 'repeatDays')})

    @p.command('alarm.add', 'change', 'Set an alarm.', arg('time', 'string', 'such as 07:30'), arg('label', 'string', 'its name'))
    def _():
        p.intent(CLOCK, 'CreateAlarmIntent', _action=ALARM + 'MTCreateAlarmIntent', _title='Clock', dateComponents=text(p.date('time')), name=text(p.arg('label')))

    @p.command('alarm.switch', 'change', 'Turn every alarm with this label on or off.', arg('label', 'string', 'the label, or part of it'),
               arg('state', 'string', 'on or off', values=['on', 'off']))
    def _():
        with p.each(alarms()) as one:
            with p.if_(one.prop('Label', 'label'), 'contains', p.arg('label')):
                for state in 'on', 'off':
                    with p.if_(p.arg('state'), 'is', state):
                        p.intent(CLOCK, 'ToggleAlarmIntent', _action=ALARM + 'MTToggleAlarmIntent', _title='Clock', alarm=one, operation='turn', state=state == 'on')
    return p
