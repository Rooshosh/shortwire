"""Apple's Reminders. Nothing here deletes."""
from pack import CONTAINS, IS, LIMIT, WHEN, Pack, arg
from shortcut import text, truth


def make(only):
    p = Pack('reminders', 'Reminders', 'Find, add and tick off reminders', only)

    def row(r):
        return {'title': r.prop('Title'), 'due': r.prop('Due Date').iso(), 'list': r.prop('List'), 'notes': r.prop('Notes'), 'done': truth(r.prop('Is Completed'))}

    @p.command('reminders', 'read', 'Open reminders, the first due first.', LIMIT)
    def _():
        p.give_list(p.find('filter.reminders', ('Is Completed', IS, False), limit=p.number_or('limit', 10), sort='Due Date'), row)

    @p.command('reminders.find', 'read', 'Search all reminders by title, also the ones that are done.', arg('text', 'string', 'part of the title'), LIMIT)
    def _():
        p.give_list(p.find('filter.reminders', ('Title', CONTAINS, p.arg('text')), limit=p.number_or('limit', 10), sort='Due Date'), row)

    @p.command('reminder.add', 'change', 'Add a reminder to the default list.', arg('title', 'string', 'what to remember'),
               arg('due', 'string', f'when to be reminded, such as {WHEN}', required=False), arg('notes', 'string', 'more text', required=False))
    def _():
        given = {'WFCalendarItemTitle': text(p.arg('title')), 'WFCalendarItemNotes': text(p.arg('notes'))}
        with p.if_(p.arg('due'), 'has a value') as timed:
            p.do('addnewreminder', **given, WFAlertEnabled='Alert', WFAlertCondition='At Time', WFAlertCustomTime=text(p.date('due')))
            timed.otherwise()
            p.do('addnewreminder', **given, WFAlertEnabled='No Alert')

    for name, does, before in ('reminder.done', 'Tick off an open reminder.', False), ('reminder.undone', 'Open a reminder again that was ticked off.', True):
        @p.command(name, 'change', does, arg('title', 'string', 'the whole title'))
        def _(before=before):
            found = p.find('filter.reminders', ('Title', IS, p.arg('title')), ('Is Completed', IS, before), limit=1, sort='Due Date')
            with p.if_(found, 'has no value'):
                p.fail('No such reminder. reminders.find shows the titles.')
            p.do('setters.reminders', WFInput=found, WFContentItemPropertyName='Is Completed', Mode='Set', WFReminderContentItemIsCompleted=not before)
    return p
