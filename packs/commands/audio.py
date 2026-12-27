"""Volume, playback and speech."""
from pack import Pack, arg
from shortcut import number, quantity, text


def make(only):
    p = Pack('audio', 'Audio', 'Volume, playback and speech', only)

    @p.command('volume', 'read', 'Media volume in percent.')
    def _():
        p.give_fields(level=number(p.percent(p.detail('Current Volume'))))

    for name, kind in {'volume.set': 'Media', 'volume.ringtone': 'Ringtone', 'volume.alarm': 'Alarms & Timers'}.items():
        @p.command(name, 'change', f'Set the {kind.lower()} volume.', arg('level', 'number', 'percent', min=0, max=100))
        def _(kind=kind):
            p.do('setvolume', WFVolumeSetting=kind, WFVolume=p.fraction('level'))

    @p.command('playing', 'read', 'The song that is playing in Music, and how far it is.')
    def _():
        song = p.do('getcurrentsong', 'Current Song', Subject='Current Song')
        with p.if_(song, 'has no value'):
            p.give('nothing')
        p.give_fields(title=song.prop('Title'), artist=song.prop('Artist'), album=song.prop('Album'),
                      at=p.do('getcurrentsong', 'Playback Time', Subject='Current Playback Time'))

    @p.command('play', 'change', 'Play or pause what was last playing.', arg('action', 'string', 'what to do', values=['Play', 'Pause', 'Play/Pause']))
    def _():
        p.do('pausemusic', WFPlayPauseBehavior=p.arg('action'))

    @p.command('play.next', 'change', 'Skip to the next track.')
    def _():
        p.do('skipforward')

    @p.command('play.previous', 'change', 'Back to the start of the track, or to the one before.', arg('to', 'string', 'where to', values=['Beginning', 'Previous Song']))
    def _():
        p.do('skipback', WFSkipBackBehavior=p.arg('to'))

    @p.command('play.seek', 'change', 'Move within what is playing.', arg('how', 'string', 'to a time, or from here', values=['To Time', 'Forward By', 'Backward By']),
               arg('seconds', 'number', 'seconds', min=0, max=36000))
    def _():
        p.do('seek', WFSeekBehavior=p.arg('how'), WFTimeInterval=quantity(p.number('seconds'), 'sec'))

    @p.command('music.play', 'change', 'Play from the Music app by name.', arg('what', 'string', 'song, artist, album or playlist'))
    def _():
        p.intent('com.apple.ShortcutsActions', 'PlayMusicTopHitAction', music=text(p.arg('what')))

    @p.command('speak', 'change', 'Say something aloud on the phone.', arg('text', 'string', 'what to say'),
               arg('language', 'string', 'such as en-US or nb-NO; the language of the phone if left out', required=False))
    def _():
        with p.if_(p.arg('language'), 'has a value') as given:
            p.do('speaktext', WFText=text(p.arg('text')), WFSpeakTextLanguage=p.arg('language'), WFSpeakTextWait=True)
            given.otherwise()
            p.do('speaktext', WFText=text(p.arg('text')), WFSpeakTextWait=True)

    @p.command('play-sound', 'change', 'Play a short notification sound.')
    def _():
        p.do('playsound')
    return p
