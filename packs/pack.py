"""A pack: commands that belong together. The job's arguments say which one with "command". build.py puts all packs in one Shortcut."""
from shortcut import INPUT, NUMBER, TEXT, Shortcut, dictionary, rows, text, var

IS, CONTAINS, BETWEEN = 4, 99, 1003         # operators in the filter of a Find action
WHEN = '2026-12-31 18:00'


class Pack(Shortcut):
    """`only` leaves out every command it returns False for, both here and in the catalog."""

    def __init__(self, ident, name, title, only):
        super().__init__(f'Shortwire {name}')
        self.ident, self.title, self.only, self.commands = ident, title, only, []
        self.set('args', self.do('detect.dictionary', 'Dictionary', WFInput=INPUT))

    def command(self, name, kind, does, *args, unlocked=False):
        """A decorator. The function below it writes the actions; without an answer of its own the answer is "done".

        `unlocked` is for actions iOS refuses on a locked phone. They would end the run without an answer."""
        def add(write):
            if not self.only(name):
                return write
            does_ = does + (' The phone must be unlocked.' if unlocked else '')
            self.commands.append({'name': name, 'pack': self.ident, 'kind': kind, 'does': does_, 'args': list(args), 'ios': '27.0'})
            self.section = name
            with self.if_(self.arg('command'), 'is', name):
                if unlocked:
                    with self.if_(self.detail('Device Is Locked'), 'is', 1):
                        self.fail('The phone is locked. Unlock it and try again.')
                write()
                if not self.actions[-1]['WFWorkflowActionIdentifier'].endswith('.output'):
                    self.give('done')
            self.section = ''
            return write
        return add

    def when_tapped(self, write):
        """A decorator for what happens when a person presses play on the pack in Shortcuts, so without a command. iOS asks some questions,
        such as the one about location, only then. Started by a notification it asks nothing, and the run hangs for two minutes."""
        self.section = 'tapped'
        with self.if_(self.arg('command'), 'has no value'):
            write()
        self.section = ''

    # Arguments, inside a command

    def arg(self, name):
        return var('args').key(name).as_(TEXT)

    def number(self, name):
        return var('args').key(name).as_(NUMBER)

    def number_or(self, name, otherwise):
        """A number that may be left out."""
        with self.if_(self.arg(name), 'has a value') as given:
            self.set(name, self.do('number', 'Number', WFNumberActionNumber=self.number(name)))
            given.otherwise()
            self.set(name, self.do('number', 'Number', WFNumberActionNumber=otherwise))
        return var(name)

    def date(self, name):
        """A date and time. One that cannot be read is an answer that says so, not a wrong date."""
        found = self.do('detect.date', 'Dates', WFInput=self.text(self.arg(name)))
        with self.if_(found, 'has no value'):
            self.fail(f'{name}: write the time like {WHEN}')
        return found

    def fraction(self, name):
        """0 to 100 as 0 to 1, which is what Apple's sliders take."""
        return self.do('math', 'Calculation Result', WFInput=self.number(name), WFMathOperation='÷', WFMathOperand=100)

    # Things several packs need

    def detail(self, name):
        return self.do('getdevicedetails', name, WFDeviceDetail=name)

    def percent(self, ref):
        times = self.do('math', 'Calculation Result', WFInput=ref.as_(NUMBER), WFMathOperation='×', WFMathOperand=100)
        return self.do('round', 'Rounded Number', WFInput=times)

    def switch(self, name, does, write):
        """A command with on, off and toggle. `write(mode)` adds the action for one of them."""
        @self.command(name, 'change', does, arg('state', 'string', 'on, off or toggle', values=['on', 'off', 'toggle']))
        def _():
            for mode in 'on', 'off', 'toggle':
                with self.if_(self.arg('state'), 'is', mode):
                    write(mode)

    def setting(self, action):
        """The usual form of an on/off action, for `switch`."""
        return lambda mode: self.do(action, **({'operation': 'toggle'} if mode == 'toggle' else {'operation': 'set', 'OnValue': mode == 'on'}))

    def find(self, action, *conditions, limit=None, sort=None, order='Oldest First'):
        """A Find action. A condition is (property, IS or CONTAINS, text), (property, IS, bool) or (property, BETWEEN, (date, date))."""
        filters = []
        for prop, operator, value in conditions:
            if isinstance(value, bool):
                values = {'Bool': value}
            elif operator == BETWEEN:
                values = {'Unit': 4, 'Date': value[0].attachment(), 'AnotherDate': value[1].attachment()}
            else:
                values = {'Unit': 4, 'String': text(value)}
            filters.append((prop, operator, values))
        return self.do(action, 'Found', WFContentItemFilter=rows(*filters) if filters else None,
                       WFContentItemLimitEnabled=limit is not None, WFContentItemLimitNumber=limit,
                       WFContentItemSortProperty=sort, WFContentItemSortOrder=order if sort else None)

    # Answers. Each ends the pack. They are JSON text, because a Shortcut hands text over unchanged.

    def _answer(self, **fields):
        self.output(self.do('dictionary', 'Dictionary', WFItems=dictionary(fields)))

    def give(self, *parts):
        self._answer(ok=True, answer=text(*parts))

    def give_fields(self, **fields):
        self._answer(ok=True, answer=fields)

    def give_list(self, items, fields):
        """One object for each item. `fields(item)` says what goes in it."""
        repeat = self.each(items)
        with repeat as item:
            self.text(self.do('dictionary', 'Dictionary', WFItems=dictionary(fields(item))))
        joined = self.do('text.combine', 'Combined Text', text=repeat.results, WFTextSeparator='Custom', WFTextCustomSeparator=',')
        self.output('{"ok":true,"answer":[', joined, ']}')

    def fail(self, *why):
        self._answer(ok=False, error=text(*why))


def arg(name, kind, does, required=True, **more):
    """An argument: kind is string, number or boolean; more is min, max or values."""
    return {'name': name, 'type': kind, 'required': required, 'does': does, **more}


LIMIT = arg('limit', 'number', 'how many at most, 10 if left out', required=False, min=1, max=50)
