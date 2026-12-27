"""Apple's Notes. Nothing here deletes or replaces text."""
from pack import CONTAINS, IS, LIMIT, Pack, arg
from shortcut import rows, text

NOTES = 'com.apple.mobilenotes'


def make(only):
    p = Pack('notes', 'Notes', 'Find, read and add notes', only)

    def find(operator, ref, limit):
        return p.intent(NOTES, 'NoteEntity', 'Notes', _action='is.workflow.actions.filter.notes', _title='Notes',
                        WFContentItemFilter=rows(('Name', operator, {'Unit': 4, 'String': text(ref)})), WFContentItemLimitEnabled=True, WFContentItemLimitNumber=limit,
                        WFContentItemSortProperty='Last Modified Date', WFContentItemSortOrder='Latest First')

    def one():
        found = find(IS, p.arg('title'), 1)
        with p.if_(found, 'has no value'):
            p.fail('No note has this title. notes.find shows the titles.')
        return found
    title = arg('title', 'string', 'the whole title; of several the newest')

    @p.command('notes.find', 'read', 'Search notes by title.', arg('text', 'string', 'part of the title'), LIMIT)
    def _():
        p.give_list(find(CONTAINS, p.arg('text'), p.number_or('limit', 10)), lambda n: {
            'title': n.prop('Name', 'name'), 'folder': n.prop('Folder', 'folder'), 'changed': n.prop('Last Modified Date', 'modificationDate').iso()})

    @p.command('note.read', 'read', 'The text of a note.', title)
    def _():
        p.give(one().prop('Body', 'content'))

    @p.command('note.add', 'change', 'Make a note. The first line is its title.', arg('text', 'string', 'the text'))
    def _():
        p.intent(NOTES, 'CreateNoteLinkAction', _action='com.apple.mobilenotes.SharingExtension', _title='Notes', WFCreateNoteInput=text(p.arg('text')), OpenWhenRun=False)

    @p.command('note.append', 'change', 'Add text at the end of a note.', title, arg('text', 'string', 'the text'))
    def _():
        p.intent(NOTES, 'AppendToNoteLinkAction', _action='is.workflow.actions.appendnote', _title='Notes', WFNote=one(), WFInput=text(p.arg('text')))
    return p
