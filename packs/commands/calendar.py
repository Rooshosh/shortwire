"""The calendars on the phone, whatever account they come from."""
from pack import BETWEEN, CONTAINS, LIMIT, WHEN, Pack, arg
from shortcut import text


def make(only):
    p = Pack('calendar', 'Calendar', 'Find and add events', only)

    def row(e):
        return {'title': e.prop('Title'), 'start': e.prop('Start Date').iso(), 'end': e.prop('End Date').iso(), 'calendar': e.prop('Calendar'),
                'place': e.prop('Location'), 'notes': e.prop('Notes')}

    @p.when_tapped
    def _():
        p.do('getupcomingevents', 'Upcoming Events', WFGetUpcomingItemCount=1, WFDateSpecifier='Any Day')

    @p.command('events', 'read', 'The next calendar events.', LIMIT)
    def _():
        p.give_list(p.do('getupcomingevents', 'Upcoming Events', WFGetUpcomingItemCount=p.number_or('limit', 10), WFDateSpecifier='Any Day'), row)

    after, before = arg('after', 'string', f'start of the period, such as {WHEN}'), arg('before', 'string', 'end of the period')

    @p.command('events.between', 'read', 'Calendar events that start in a period.', after, before, LIMIT)
    def _():
        p.give_list(p.find('filter.calendarevents', ('Start Date', BETWEEN, (p.date('after'), p.date('before'))), limit=p.number_or('limit', 10), sort='Start Date'), row)

    @p.command('events.find', 'read', 'Search calendar events by title in a period.', arg('text', 'string', 'part of the title'), after, before, LIMIT)
    def _():
        p.give_list(p.find('filter.calendarevents', ('Title', CONTAINS, p.arg('text')), ('Start Date', BETWEEN, (p.date('after'), p.date('before'))),
                           limit=p.number_or('limit', 10), sort='Start Date'), row)

    @p.command('event.add', 'change', 'Add an event to the default calendar. Nobody is invited. Answers with the event as it was made.', arg('title', 'string', 'title'), arg('start', 'string', f'such as {WHEN}'),
               arg('end', 'string', 'when it ends'), arg('place', 'string', 'where', required=False), arg('notes', 'string', 'more text', required=False))
    def _():
        e = p.do('addnewevent', 'New Event', WFCalendarItemTitle=text(p.arg('title')), WFCalendarItemStartDate=text(p.date('start')), WFCalendarItemEndDate=text(p.date('end')),
             WFCalendarItemLocation=text(p.arg('place')), WFCalendarItemNotes=text(p.arg('notes')), ShowWhenRun=False)
        p.give_fields(**row(e))     # what is in the calendar now, not what was asked for
    return p
