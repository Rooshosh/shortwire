"""Apps, links, the clipboard, notifications and questions."""
from pack import Pack, arg
from shortcut import CLIPBOARD, text


def make(only):
    p = Pack('apps', 'Apps', 'Open apps and links, clipboard, notify, ask', only)

    @p.command('app', 'read', 'The app on the screen now.')
    def _():
        p.give(p.do('getcurrentapp', 'Current App'))

    @p.command('app.open', 'change', 'Open an app.', arg('name', 'string', 'the name under its icon, or its bundle id'), unlocked=True)
    def _():
        p.do('openapp', WFSelectedApp=p.text(p.arg('name')))

    @p.command('url.open', 'change', 'Open a web address or an app link.', arg('url', 'string', 'https://… or a link an app understands'), unlocked=True)
    def _():
        p.do('openurl', WFInput=text(p.arg('url')))

    @p.command('home-screen', 'change', 'Go to the Home Screen.', unlocked=True)
    def _():
        p.do('returntohomescreen')

    @p.command('clipboard', 'read', 'The text on the clipboard.')
    def _():
        p.give(CLIPBOARD)

    @p.command('clipboard.set', 'change', 'Put text on the clipboard.', arg('text', 'string', 'the text'))
    def _():
        p.do('setclipboard', WFInput=p.text(p.arg('text')))

    @p.command('notify', 'change', 'Show a notification on the phone.', arg('title', 'string', 'first line'), arg('body', 'string', 'text below', required=False))
    def _():
        p.do('notification', WFNotificationActionTitle=text(p.arg('title')), WFNotificationActionBody=text(p.arg('body')))

    @p.command('ask', 'read', 'Ask the person holding the phone a question and wait for a typed answer.', arg('question', 'string', 'the question'))
    def _():
        p.give(p.do('ask', 'Ask for Input', WFAskActionPrompt=text(p.arg('question')), WFInputType='Text'))

    @p.command('choose', 'read', 'Let the person holding the phone pick one of several answers.', arg('question', 'string', 'the question'),
               arg('options', 'string', 'the answers, with | between them'))
    def _():
        options = p.do('text.split', 'Split Text', text=text(p.arg('options')), WFTextSeparator='Custom', WFTextCustomSeparator='|')
        p.give(p.do('choosefromlist', 'Chosen Item', WFInput=options, WFChooseFromListActionPrompt=text(p.arg('question'))))
    return p
