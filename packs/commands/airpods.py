"""AirPods. The phone asks which ones when the pack is added, because each pair has its own address."""
from pack import Pack, arg
from shortcut import var

MODES = {'off': 'Normal', 'noise-cancellation': 'ActiveNoiseCancellation', 'transparency': 'Transparency', 'adaptive': 'Adaptive'}


def make(only):
    p = Pack('airpods', 'AirPods', 'Listening mode of AirPods', only)

    @p.command('airpods', 'change', 'Listening mode of the AirPods chosen when the pack was added. They must be connected.',
               arg('mode', 'string', 'adaptive only where the AirPods have it', values=list(MODES)))
    def _():
        p.set('mode', p.text(''))
        for mode, apple in MODES.items():
            with p.if_(p.arg('mode'), 'is', mode):
                p.set('mode', p.text(apple))
        p.do('listeningmode.set', WFListeningMode=var('mode'))
        p.ask_at_import('WFRoute', 'Which AirPods?')
    return p
