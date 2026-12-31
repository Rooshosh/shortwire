"""Apple's Reminders. Nothing here deletes."""
from pack import BETWEEN, CONTAINS, IS, LIMIT, WHEN, Pack, arg
from shortcut import text, truth


NONE = 'No such reminder. reminders.find shows the titles.'


def make(only):
    p = Pack('reminders', 'Reminders', 'Find, add and tick off reminders', only)

    def row(r):
        return {'title': r.prop('Title'), 'due': r.prop('Due Date').iso(), 'list': r.prop('List'), 'notes': r.prop('Notes'), 'done': truth(r.prop('Is Completed'))}

    def made(r):
        """What is in Reminders now, not what was asked for."""
        p.give_fields(title=r.prop('Title'), due=r.prop('Due Date').iso(), list=r.prop('List'), notes=r.prop('Notes'))

    @p.when_tapped
    def _():
        p.find('filter.reminders', ('Is Completed', IS, False), limit=1)

    @p.command('reminders', 'read', 'Open reminders, the first due first.', LIMIT)
    def _():
        p.give_list(p.find('filter.reminders', ('Is Completed', IS, False), limit=p.number_or('limit', 10), sort='Due Date'), row)

    @p.command('reminders.find', 'read', 'Search all reminders by title, also the ones that are done.', arg('text', 'string', 'part of the title'), LIMIT)
    def _():
        p.give_list(p.find('filter.reminders', ('Title', CONTAINS, p.arg('text')), limit=p.number_or('limit', 10), sort='Due Date'), row)

    @p.command('reminders.due', 'read', 'Open reminders that are due in a period.', arg('after', 'string', f'start of the period, such as {WHEN}'),
               arg('before', 'string', 'end of the period'), LIMIT)
    def _():
        p.give_list(p.find('filter.reminders', ('Is Completed', IS, False), ('Due Date', BETWEEN, (p.date('after'), p.date('before'))),
                           limit=p.number_or('limit', 10), sort='Due Date'), row)

    @p.command('reminder.add', 'change', 'Add a reminder to the default list. Answers with the reminder as it was made.', arg('title', 'string', 'what to remember'),
               arg('due', 'string', f'when to be reminded, such as {WHEN}', required=False), arg('notes', 'string', 'more text', required=False))
    def _():
        given = {'WFCalendarItemTitle': text(p.arg('title')), 'WFCalendarItemNotes': text(p.arg('notes'))}
        with p.if_(p.arg('due'), 'has a value') as timed:
            made(p.do('addnewreminder', 'New Reminder', **given, WFAlertEnabled='Alert', WFAlertCondition='At Time', WFAlertCustomTime=text(p.date('due'))))
            timed.otherwise()
            made(p.do('addnewreminder', 'New Reminder', **given, WFAlertEnabled='No Alert'))

    def the_one(done):
        found = p.find('filter.reminders', ('Title', IS, p.arg('title')), ('Is Completed', IS, done), limit=1, sort='Due Date')
        with p.if_(found, 'has no value'):
            p.fail(NONE)
        with p.if_(found.prop('Title'), 'is not', p.arg('title')):      # Find is not trusted alone: see notes.py
            p.fail(NONE)
        return found

    @p.command('reminder.reschedule', 'change', 'Give an open reminder another time.', arg('title', 'string', 'the whole title'), arg('due', 'string', f'such as {WHEN}'))
    def _():
        due = p.date('due')
        p.do('setters.reminders', WFInput=the_one(False), WFContentItemPropertyName='Due Date', Mode='Set', WFReminderContentItemDueDate=text(due))

    for name, does, before in ('reminder.done', 'Tick off an open reminder.', False), ('reminder.undone', 'Open a reminder again that was ticked off.', True):
        @p.command(name, 'change', does, arg('title', 'string', 'the whole title'))
        def _(before=before):
            p.do('setters.reminders', WFInput=the_one(before), WFContentItemPropertyName='Is Completed', Mode='Set', WFReminderContentItemIsCompleted=not before)
    return p
