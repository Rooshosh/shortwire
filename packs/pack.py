"""A pack: one Shortcut that holds several commands. The job's arguments say which one with "command"."""
from shortcut import INPUT, NUMBER, TEXT, Shortcut, dictionary, number, text, var


class Pack(Shortcut):
    """`only` leaves out every command it returns False for, both here and in the catalog."""

    def __init__(self, ident, name, title, only=lambda command: True):
        super().__init__(f'Shortwire {name}')
        self.ident, self.title, self.only, self.commands = ident, title, only, []
        self.set('args', self.do('detect.dictionary', 'Dictionary', WFInput=INPUT))

    def command(self, name, kind, does, *args):
        """A decorator. The function below it writes the actions; without `give` in it the answer is "done"."""
        def add(write):
            if not self.only(name):
                return write
            self.commands.append({'name': name, 'pack': self.ident, 'kind': kind, 'does': does, 'args': list(args), 'ios': '27.0'})
            self.section = name
            with self.if_(self.arg('command'), 'is', name):
                write(self)
                if not self.actions[-1]['WFWorkflowActionIdentifier'].endswith('.output'):
                    self.give('done')
            self.section = ''
            return write
        return add

    # Arguments, inside a command

    def arg(self, name):
        return var('args').key(name).as_(TEXT)

    def number(self, name):
        return var('args').key(name).as_(NUMBER)

    # Answers. Each ends the pack. They are JSON text, because a Shortcut hands text over unchanged.

    def give(self, *parts):
        self.output(self.do('dictionary', 'Dictionary', WFItems=dictionary({'v': number(1), 'ok': True, 'answer': text(*parts)})))

    def give_fields(self, **fields):
        self.output(self.do('dictionary', 'Dictionary', WFItems=dictionary({'v': number(1), 'ok': True, 'answer': fields})))

    def give_list(self, items, fields):
        """One object for each item. `fields(item)` says what goes in it."""
        repeat = self.each(items)
        with repeat as item:
            self.text(self.do('dictionary', 'Dictionary', WFItems=dictionary(fields(item))))
        joined = self.do('text.combine', 'Combined Text', text=repeat.results, WFTextSeparator='Custom', WFTextCustomSeparator=',')
        self.output('{"v":1,"ok":true,"answer":[', joined, ']}')

    def fail(self, *why):
        self.output(self.do('dictionary', 'Dictionary', WFItems=dictionary({'v': number(1), 'ok': False, 'error': text(*why)})))


def arg(name, kind, does, required=True, **more):
    """An argument: kind is string, number or boolean; more is min, max or values."""
    return {'name': name, 'type': kind, 'required': required, 'does': does, **more}
