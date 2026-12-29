"""The Shortcut named Shortwire: a wake-up starts it, it fetches jobs, checks them, runs a pack and posts the answer.

DESIGN.md has the messages. Two things about Shortcuts shape this file. An action that fails ends the whole run, and
nothing can catch that, so whatever can be checked is checked first. And every wake-up starts a run of its own, also
while another is going, so the runs have to agree on who takes a job: the newest does, see `_take_turn`.
"""
from shortcut import INPUT, NUMBER, Shortcut, dictionary, number, rows, text, var

NAME = 'Shortwire'
BARK = {'BundleIdentifier': 'me.fin.bark', 'Name': 'Bark', 'TeamIdentifier': '5U8LBRXG3A'}
WAKE_TITLE = 'shortwire'
CLOCK_SLACK = 120       # seconds a job's time may be off
LOOKS = 9               # looks without a job before it stops, with 1, 2, 3 up to 8 s between them, about 45 s in all: an agent thinks for some
                        # seconds between two commands, and a phone that still looks answers in one. ntfy.sh hands out a job only
                        # 1.3 s after it was sent, so the first look may find nothing
FEW = 4                 # looks when nothing has come at all, about 10 s. iOS keeps every wake-up that came during a run and starts a run for
                        # each one afterwards, and those must not listen for 45 s each
KEPT = 3700             # characters of ids remembered, a hundred of them, so a job that comes twice runs once
SEEN, TURN = 'shortwire-seen', 'shortwire-turn'        # names in what Shortcuts stores between runs
SETUP = 'shortwire-setup'       # kept for this Shortcut alone: another one that asks for the same name gets nothing
QUESTION = 'Paste the setup line that "shortwire setup" shows on your computer. It starts with { and ends with }.'
# The same line, given as input by the button on the install page.
LINE = r'^\{"v":1,"jobs":"https?://[^"\s]+","answers":"https?://[^"\s]+","key":"\w{16,}"[^\n]*\}$'
LOOK, REPLACE = 'Look for commands now', 'Paste a new setup line'


def dispatcher():
    s = Shortcut(NAME)
    s.automation('WFNotificationTrigger', SelectedApps=BARK, Conditions=rows(('Title', 0, {'Title': WAKE_TITLE})))

    s.section = 'setup'
    s.set('line', s.do('getstoredcontent', 'Stored Content', WFStoredContentKey=SETUP))
    # A notification hands itself over as input, and a person who presses play hands over nothing. Only a person may be asked:
    # with nobody there a question would wait until iOS ends the run.
    with s.if_(INPUT, 'has a value') as woken:
        with s.if_(var('line'), 'has no value'):
            _by_link(s)
        woken.otherwise()
        _by_hand(s)
    setup = s.set('setup', s.do('detect.dictionary', 'Dictionary', WFInput=s.text(var('line'))))
    s.set('installed', s.text('\n', s.do('getmyworkflows', 'My Shortcuts'), '\n'))
    s.set('idle', s.do('number', 'Number', WFNumberActionNumber=0))

    _tell_the_computer(s)
    _take_turn(s)
    with s.times(200):
        s.section = 'fetch'
        _stop_unless_my_turn(s)
        page = s.do('downloadurl', 'Contents of URL', WFURL=text(setup.key('jobs')), WFHTTPMethod='GET', ShowHeaders=True, WFHTTPHeaders=_headers())
        s.set('idle', s.do('math', 'Calculation Result', WFInput=var('idle'), WFMathOperation='+', WFMathOperand=1))
        with s.each(s.do('text.split', 'Split Text', text=text(page), WFTextSeparator='New Lines')) as line:
            with s.if_(line, 'contains', '"sig"'):
                s.set('job', s.do('detect.dictionary', 'Dictionary', WFInput=s.text(line)))
                _handle(s, var('job'))
        s.section = 'wait'
        with s.if_(var('idle'), '>', FEW - 1):
            with s.if_(var('stay'), 'has no value'):
                s.do('exit')
        with s.if_(var('idle'), '>', LOOKS - 1):
            s.do('exit')
        s.do('delay', WFDelayTime=var('idle'))
    return s


def _by_link(s):
    """The install page can start Shortwire with the setup line as input, which saves copying and pasting. Any page or notification could
    do the same with a line of its own, so this works only before Shortwire is set up, and only after a person has said yes."""
    given = s.text(INPUT)
    with s.if_(s.do('text.match', 'Matches', text=text(given), WFMatchTextPattern=LINE), 'has a value') as linked:
        s.do('alert', WFAlertActionTitle='Connect this device to your computer?', WFAlertActionCancelButtonShown=True, WFAlertActionMessage=
             'An agent there can then use Shortwire here. Go on only if you have just run "shortwire setup" yourself. If iOS asks something after this, allow it.')
        _keep(s, given)
        linked.otherwise()
        s.do('notification', WFNotificationActionTitle='Shortwire is not set up',
             WFNotificationActionBody='Run "shortwire setup" on your computer and follow the page it opens.')
        s.do('exit')


def _by_hand(s):
    """What the play button does: ask for the setup line, or offer a new one. Then the run goes on, so that iOS asks what it has to
    ask, for example about the server, while somebody is there to answer."""
    s.set('stay', s.text('yes'))
    s.set('ask', s.text('yes'))
    with s.if_(var('line'), 'has a value'):
        choices = s.do('text.split', 'Split Text', text=f'{LOOK}\n{REPLACE}', WFTextSeparator='New Lines')
        chosen = s.do('choosefromlist', 'Chosen Item', WFInput=choices, WFChooseFromListActionPrompt='Shortwire is set up.')
        with s.if_(chosen, 'is', LOOK):
            s.set('ask', s.text('no'))
    with s.if_(var('ask'), 'is', 'yes'):
        given = s.text(s.do('ask', 'Ask for Input', WFAskActionPrompt=QUESTION, WFInputType='Text'))
        read = s.do('detect.dictionary', 'Dictionary', WFInput=given)
        # All of it in one text, so that one look tells whether something is missing.
        parts = s.text(read.key('jobs'), ' | ', read.key('answers'), ' | ', read.key('key'), ' |')
        whole = s.do('text.match', 'Matches', text=text(parts), WFMatchTextPattern=r'^https?://\S+ \| https?://\S+ \| \S{16,} \|$')
        with s.if_(whole, 'has no value'):
            s.do('alert', WFAlertActionTitle='That is not the setup line', WFAlertActionMessage=QUESTION, WFAlertActionCancelButtonShown=False)
            s.do('exit')
        _keep(s, given)
        s.do('alert', WFAlertActionTitle='Shortwire is set up', WFAlertActionCancelButtonShown=False, WFAlertActionMessage=
             'Its automation has to be on too: the arrow after "Bark", then Enabled. Now Shortwire looks for commands for a few seconds. If iOS asks something, allow it.')


def _keep(s, line):
    s.do('setstoredcontent', WFStoredContentKey=SETUP, WFInput=text(line))
    s.set('line', line)
    s.set('new', s.text('yes'))


def _tell_the_computer(s):
    """Bark makes its address on the phone, and the computer needs it to wake the phone. The install page put it into the setup line, so
    send it from there, signed like an answer. Only ever after a person has set Shortwire up."""
    s.section = 'connect'
    wake = var('setup').key('wake')
    with s.if_(var('new'), 'has a value'):
        with s.if_(wake, 'has a value'):
            s.set('body', s.text(s.do('dictionary', 'Dictionary', WFItems=dictionary({'ok': True, 'answer': {'wake': wake}}))))
            _answer(s, s.text('connected'), s.text(var('setup').key('key')))


def _take_turn(s):
    """Of several runs only the newest takes jobs. It says so, then waits a second, which is far longer than an older run
    needs between seeing that it is still its turn and remembering the job it takes. Without this one job ran twice."""
    s.section = 'turn'
    s.set('me', s.text(s.do('number.random', 'Random Number', WFRandomNumberMinimum=1, WFRandomNumberMaximum=999999999)))
    s.do('setstoredcontent', WFStoredContentKey=TURN, WFInput=text(var('me')))
    s.do('delay', WFDelayTime=1)


def _stop_unless_my_turn(s):
    with s.if_(s.text(s.do('getstoredcontent', 'Stored Content', WFStoredContentKey=TURN)), 'is not', var('me')):
        s.do('exit')


def _headers():
    # Empty with ntfy. With an own relay it is the key; the signing key never goes to a server that is not the user's.
    return dictionary({'X-Shortwire-Key': var('setup').key('relay_key')})


def _handle(s, job):
    """Run one job, unless it has been seen before."""
    s.section = 'check'
    ident = s.text(job.key('id'))
    seen = s.text(s.do('getstoredcontent', 'Stored Content', WFStoredContentKey=SEEN))
    with s.if_(s.text(seen, '\n', var('forged')), 'does not contain', ident):
        name, key = s.text(job.key('run')), var('setup').key('key')
        signed = s.text(key, '\n', ident, '\n', job.key('t'), '\n', name, '\n', job.key('args'), '\n', key)
        with s.if_(s.do('hash', 'Hash', WFInput=signed, WFHashType='SHA256'), 'is', text(job.key('sig'))) as genuine:
            # Remembered before anything else: if the run dies halfway, the next wake-up must not do the same thing again,
            # and a job refused for its time must not run once that time has come.
            _stop_unless_my_turn(s)
            newest = s.do('text.match', 'Matches', text=text(ident, '\n', seen), WFMatchTextPattern=r'\A[\s\S]{1,%d}' % KEPT)
            s.do('setstoredcontent', WFStoredContentKey=SEEN, WFInput=text(newest))
            _check(s, job, name)
            s.section = 'run'
            with s.if_(var('problem'), 'is not', 'none') as refused:
                _fail(s, var('problem'))
                refused.otherwise()
                _run(s, job, name)
            genuine.otherwise()
            # Remembered for this run only, or a stranger could fill the memory with junk.
            s.set('forged', s.text(var('forged'), '\n', ident))
            _fail(s, 'Wrong signature: the phone and the computer have different keys. Run "shortwire setup" and add Shortwire to the phone again.')
        s.section = 'answer'
        _answer(s, ident, key)


def _answer(s, ident, key):
    """Post what the variable `body` holds. The signature is over its exact characters, so nothing may rewrite it here."""
    body = s.text(var('body'))
    sig = s.do('hash', 'Hash', WFInput=s.text(key, '\n', ident, '\nanswer\n', body, '\n', key), WFHashType='SHA256')
    full = s.do('dictionary', 'Dictionary', WFItems=dictionary({'v': number(1), 'id': ident, 'body': body, 'sig': sig}))
    s.do('downloadurl', 'Contents of URL', WFURL=text(var('setup').key('answers')), WFHTTPMethod='POST', ShowHeaders=True,
         WFHTTPHeaders=_headers(), WFHTTPBodyType='File', WFRequestVariable=s.text(full))
    s.set('idle', s.do('number', 'Number', WFNumberActionNumber=0))
    s.set('stay', s.text('yes'))        # an agent that asked for one thing often asks for the next


def _check(s, job, name):
    """Leave "none" or what is wrong in the variable `problem`."""
    s.set('problem', s.text('none'))
    with s.if_(var('installed'), 'does not contain', text('\n', name, '\n')):
        s.set('problem', s.text(name, ' is not on this phone. Add it first.'))
    # "Replace" on a newer version of a pack can leave both (iOS 27.0), and then iOS finds neither by name.
    twice = s.do('text.match', 'Matches', text=text(var('installed')), WFMatchTextPattern=text(r'\n', name, r'\n(?:[\s\S]*\n)?', name, r'\n'))
    with s.if_(twice, 'has a value'):
        s.set('problem', s.text('This phone has more than one ', name, '. Delete all but the newest in the Shortcuts app.'))
    with s.if_(name, 'begins with', NAME + ' ') as ours:
        ours.otherwise()
        s.set('problem', s.text('Shortwire runs only Shortcuts whose name begins with "Shortwire ".'))
    now = s.do('date', 'Date', WFDateActionMode='Current Date').as_(NUMBER)      # a date read as a number is Unix time
    age = s.do('math', 'Calculation Result', WFInput=now, WFMathOperation='-', WFMathOperand=job.key('t').as_(NUMBER))
    age = s.do('round', 'Rounded Number', WFInput=age)
    for condition, limit in ('>', CLOCK_SLACK), ('<', -CLOCK_SLACK):
        with s.if_(age, condition, limit):
            s.set('problem', s.text('By the clock of this phone the job is ', age, ' seconds old. Set both clocks to automatic time.'))
    # What this phone allows, if the setup line names it. It is checked here because the computer is where an agent could change it.
    only = var('setup').key('only')
    with s.if_(only, 'has a value'):
        command = s.do('detect.dictionary', 'Dictionary', WFInput=s.text(job.key('args'))).key('command')
        with s.if_(s.text(' ', only, ' '), 'does not contain', text(' ', command, ' ')):
            s.set('problem', s.text('The setup line on this phone does not allow ', command, '.'))


def _run(s, job, name):
    made = s.text(s.do('runworkflow', 'Shortcut Result', WFWorkflowName=text(name), WFInput=s.text(job.key('args'))))
    with s.if_(made, 'contains', '"ok"') as answered:
        s.set('body', made)
        answered.otherwise()
        _fail(s, text(name, ' ended without an answer. It may be older than the command: add the newest.'))


def _fail(s, why):
    s.set('body', s.text(s.do('dictionary', 'Dictionary', WFItems=dictionary({'ok': False, 'error': why}))))
