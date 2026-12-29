"""Apple's Notes. Nothing here deletes or replaces text."""
from pack import CONTAINS, LIMIT, Pack, arg
from shortcut import rows, text

NOTES = 'com.apple.mobilenotes'


def make(only):
    p = Pack('notes', 'Notes', 'Find, read and add notes', only)

    def find(operator, ref, limit):
        return p.intent(NOTES, 'NoteEntity', 'Notes', _action='is.workflow.actions.filter.notes', _title='Notes',
                        WFContentItemFilter=rows(('Name', operator, {'Unit': 4, 'String': text(ref)})), WFContentItemLimitEnabled=True, WFContentItemLimitNumber=limit,
                        WFContentItemSortProperty='Last Modified Date', WFContentItemSortOrder='Latest First')

    def with_this_title(act):
        """Does `act` with the newest note of exactly this title, or says that there is none. Every title is compared here: asked for a title
        that did not exist, Find with "is" gave the newest notes instead, and text went into one. With "contains" it looks for words, also
        in the text of notes, and finds nothing when there is a "!" among them."""
        words = p.do('text.replace', 'Updated Text', WFInput=p.text(p.arg('title')), WFReplaceTextFind=r'[^\p{L}\p{N}]+', WFReplaceTextReplace=' ', WFReplaceTextRegularExpression=True)
        with p.each(find(CONTAINS, words, 50)) as note:
            with p.if_(note.prop('Name', 'name'), 'is', p.arg('title')):
                act(note)
        p.fail('No note has this title. notes.find shows the titles.')
    title = arg('title', 'string', 'the whole title; of several the newest')

    @p.command('notes.find', 'read', 'Search notes, the last changed first. iOS looks for the words in the titles and the text.', arg('text', 'string', 'whole words, without punctuation'), LIMIT)
    def _():
        p.give_list(find(CONTAINS, p.arg('text'), p.number_or('limit', 10)), lambda n: {
            'title': n.prop('Name', 'name'), 'folder': n.prop('Folder', 'folder'), 'changed': n.prop('Last Modified Date', 'modificationDate').iso()})

    @p.command('note.read', 'read', 'The text of a note.', title)
    def _():
        with_this_title(lambda note: p.give(note.prop('Body', 'content')))

    @p.command('note.add', 'change', 'Make a note. The first line is its title.', arg('text', 'string', 'the text'))
    def _():
        p.intent(NOTES, 'CreateNoteLinkAction', _action='com.apple.mobilenotes.SharingExtension', _title='Notes', WFCreateNoteInput=text(p.arg('text')), OpenWhenRun=False)

    @p.command('note.append', 'change', 'Add text at the end of a note.', title, arg('text', 'string', 'the text'))
    def _():
        def append(note):
            p.intent(NOTES, 'AppendToNoteLinkAction', _action='is.workflow.actions.appendnote', _title='Notes', WFNote=note, WFInput=text(p.arg('text')))
            p.give('done')
        with_this_title(append)
    return p
