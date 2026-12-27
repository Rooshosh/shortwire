"""Write an Apple Shortcut as Python.

Shortcuts stores a Shortcut as a property list: a flat list of actions, each with an identifier and
parameters. This file holds the few shapes those parameters take. The names of actions and parameters are
Apple's; they are not documented, and were read from Shortcuts itself.
"""
import plistlib
import uuid

NAMESPACE = uuid.UUID('b5f3d0a6-3c1e-4f7b-9a52-0d6e8c417b90')
SLOT = '\ufffc'         # the character that stands for a variable inside text
TEXT, NUMBER, DATE = 'WFStringContentItem', 'WFNumberContentItem', 'WFDateContentItem'
CONDITIONS = {'<': 0, '>': 2, 'is': 4, 'is not': 5, 'begins with': 8, 'contains': 99, 'does not contain': 999, 'has a value': 100, 'has no value': 101}


class Ref:
    """Something an earlier action made: its output, a variable or the Shortcut's input."""

    def __init__(self, source, steps=()):
        self.source, self.steps = source, tuple(steps)

    def _then(self, kind, **step):
        return Ref(self.source, self.steps + ({'Type': f'WF{kind}VariableAggrandizement', **step},))

    def key(self, name):
        """One value of a dictionary."""
        return self._then('DictionaryValue', DictionaryKey=name)

    def as_(self, item_class):
        return self._then('Coercion', CoercionItemClass=item_class)

    def prop(self, name, app_property=None):
        """A property such as Title. Properties that belong to an app also need the app's own name for them."""
        return self._then('Property', PropertyName=name, **({'PropertyUserInfo': app_property} if app_property else {}))

    def iso(self):
        """A date as 2026-12-31T18:00:00+01:00, whatever the language and region of the phone."""
        return self._then('DateFormat', WFDateFormatStyle='ISO 8601', WFISO8601IncludeTime=True)

    def token(self):
        return {**self.source, **({'Aggrandizements': list(self.steps)} if self.steps else {})}

    def attachment(self):
        return {'Value': self.token(), 'WFSerializationType': 'WFTextTokenAttachment'}


INPUT = Ref({'Type': 'ExtensionInput'})
CLIPBOARD = Ref({'Type': 'Clipboard'})
NOW = Ref({'Type': 'CurrentDate'})


def var(name):
    return Ref({'Type': 'Variable', 'VariableName': name})


def text(*parts):
    """Text with variables in it. Without any it is a plain string. Text made earlier comes back as it is."""
    if len(parts) == 1 and isinstance(parts[0], dict):
        return parts[0]
    string, slots = '', {}
    for part in parts:
        if isinstance(part, Ref):
            slots['{%d, 1}' % (len(string.encode('utf-16-le')) // 2)] = part.token()
            string += SLOT
        else:
            string += str(part)
    if not slots:
        return string
    return {'Value': {'string': string, 'attachmentsByRange': slots}, 'WFSerializationType': 'WFTextTokenString'}


def _token_string(value):
    made = text(value)
    return made if isinstance(made, dict) else {'Value': {'string': made}, 'WFSerializationType': 'WFTextTokenString'}


def dictionary(values):
    """A dictionary as the Dictionary action stores it. A Python bool stays true or false; a Ref to a number or to
    a yes/no goes in with `number(ref)` or `truth(ref)`; everything else is text."""
    items = []
    for key, value in values.items():
        kind = 0
        if isinstance(value, bool):
            value = _As(4, value)
        if isinstance(value, _As) and value.kind == 4:
            held = value.value.attachment() if isinstance(value.value, Ref) else value.value
            kind, value = 4, {'Value': held, 'WFSerializationType': 'WFNumberSubstitutableState'}
        elif isinstance(value, _As):
            kind, value = value.kind, _token_string(value.value)
        elif isinstance(value, dict) and 'WFSerializationType' not in value:
            kind, value = 1, {'Value': dictionary(value), 'WFSerializationType': 'WFDictionaryFieldValue'}
        else:
            value = _token_string(value)
        items.append({'WFItemType': kind, 'WFKey': _token_string(key), 'WFValue': value})
    return {'Value': {'WFDictionaryFieldValueItems': items}, 'WFSerializationType': 'WFDictionaryFieldValue'}


class _As:
    def __init__(self, kind, value):
        self.kind, self.value = kind, value


def number(value):
    return _As(3, value)


def truth(value):
    return _As(4, value)


def quantity(ref, unit):
    return {'Value': {'Magnitude': ref.token() if isinstance(ref, Ref) else ref, 'Unit': unit}, 'WFSerializationType': 'WFQuantityFieldValue'}


def rows(*conditions):
    """The filter of a Find action or an automation: (property, operator number, values) for each row, all must hold."""
    return {'Value': {'WFActionParameterFilterPrefix': 1, 'WFContentPredicateBoundedDate': False, 'WFActionParameterFilterTemplates': [
        {'Property': prop, 'Operator': operator, 'Values': values, 'Removable': True} for prop, operator, values in conditions]},
        'WFSerializationType': 'WFContentPredicateTableTemplate'}


class Shortcut:
    def __init__(self, name, color=431817727, glyph=59511):
        self.name, self.color, self.glyph = name, color, glyph
        self.actions, self.questions, self.automations = [], [], []
        self.section, self._seen, self._depth = '', {}, 0

    def _identity(self, kind):
        """iOS remembers "Always Allow" for one action by its UUID. So the UUID comes from the section
        and the kind of action, never from the position: an edit in one command must not make iOS ask again about another."""
        place = (self.section, kind)
        self._seen[place] = self._seen.get(place, 0) + 1
        return str(uuid.uuid5(NAMESPACE, f'{self.name}/{self.section}/{kind}/{self._seen[place]}')).upper()

    def do(self, action, _output='Result', /, **parameters):
        """Add an action. Parameters that are None are left out. Returns a Ref to what the action makes."""
        identity = self._identity(action)
        if not action.startswith(('com.', 'is.workflow.')):
            action = 'is.workflow.actions.' + action
        given = {k: v.attachment() if isinstance(v, Ref) else v for k, v in parameters.items() if v is not None}
        self.actions.append({'WFWorkflowActionIdentifier': action, 'WFWorkflowActionParameters': {'UUID': identity, **given}})
        return Ref({'Type': 'ActionOutput', 'OutputUUID': identity, 'OutputName': _output})

    def intent(self, app, name, _output='Result', /, _action=None, _title=None, **parameters):
        """An action that belongs to one of Apple's apps. Without ShowWhenRun=False its result box waits for a tap."""
        return self.do(_action or f'{app}.{name}', _output, AppIntentDescriptor={
            'TeamIdentifier': '0000000000', 'BundleIdentifier': app, 'Name': _title or app.split('.')[-1], 'AppIntentIdentifier': name},
            **{'ShowWhenRun': False, **parameters})

    def text(self, *parts):
        return self.do('gettext', 'Text', WFTextActionText=text(*parts))

    def set(self, name, value):
        self.do('setvariable', WFVariableName=name, WFInput=value)
        return var(name)

    def output(self, *parts):
        """Stop this Shortcut here and hand this text back."""
        self.do('output', WFOutput=text(self.text(*parts)))

    def ask_at_import(self, parameter, question, default=''):
        """Ask for this parameter of the last action when the Shortcut is added."""
        self.questions.append({'ActionIndex': len(self.actions) - 1, 'Category': 'Parameter', 'ParameterKey': parameter, 'Text': question, 'DefaultValue': default})

    def automation(self, trigger, **parameters):
        self.automations.append({'WFTriggerIdentifier': trigger, 'WFTriggerUUID': self._identity(trigger), 'WFTriggerSerializedParameters': parameters})

    # Blocks. Each is a `with` statement; the matching end action is added when it closes.

    def _block(self, action, group, mode, **parameters):
        self.do(action, GroupingIdentifier=group, WFControlFlowMode=mode, **parameters)

    def if_(self, ref, condition, value=None):
        return _If(self, ref, condition, value)

    def each(self, ref):
        return _Repeat(self, 'repeat.each', 'Repeat Item', WFInput=ref)

    def times(self, count):
        return _Repeat(self, 'repeat.count', 'Repeat Index', WFRepeatCount=count)

    def plist(self):
        return {
            'WFWorkflowActions': self.actions,
            'WFWorkflowClientVersion': '4711', 'WFWorkflowMinimumClientVersion': 900, 'WFWorkflowMinimumClientVersionString': '900',
            'WFWorkflowIcon': {'WFWorkflowIconStartColor': self.color, 'WFWorkflowIconGlyphNumber': self.glyph},
            'WFWorkflowImportQuestions': self.questions, 'WFWorkflowTypes': [],
            'WFWorkflowInputContentItemClasses': [TEXT, 'WFDictionaryContentItem'], 'WFWorkflowOutputContentItemClasses': [],
            'WFWorkflowHasShortcutInputVariables': True,
            **({'WFWorkflowTriggers': self.automations} if self.automations else {})}

    def file(self):
        return plistlib.dumps(self.plist(), fmt=plistlib.FMT_BINARY)


class _If:
    def __init__(self, shortcut, ref, condition, value):
        self.shortcut, self.group = shortcut, shortcut._identity('group')
        parameters = {}
        if isinstance(value, (int, float)):
            ref, parameters = ref.as_(NUMBER), {'WFNumberValue': str(value)}
        elif value is not None:     # a value out of a dictionary has no type, and Shortcuts then cannot compare it
            ref, parameters = ref.as_(TEXT), {'WFConditionalActionString': text(value)}
        shortcut._block('conditional', self.group, 0, WFInput={'Type': 'Variable', 'Variable': ref.attachment()}, WFCondition=CONDITIONS[condition], **parameters)

    def __enter__(self):
        return self

    def otherwise(self):
        self.shortcut._block('conditional', self.group, 1)

    def __exit__(self, kind, *_):
        if kind is None:
            self.shortcut._block('conditional', self.group, 2)


class _Repeat:
    def __init__(self, shortcut, action, item, **parameters):
        self.shortcut, self.action, self.item, self.group = shortcut, action, item, shortcut._identity('group')
        shortcut._block(action, self.group, 0, **parameters)

    def __enter__(self):
        self.shortcut._depth += 1       # Shortcuts calls the item of a repeat inside a repeat "Repeat Item 2"
        return var(self.item if self.shortcut._depth == 1 else f'{self.item} {self.shortcut._depth}')

    def __exit__(self, kind, *_):
        self.shortcut._depth -= 1
        if kind is None:
            self.shortcut._block(self.action, self.group, 2)
            self.results = Ref({'Type': 'ActionOutput', 'OutputUUID': self.shortcut.actions[-1]['WFWorkflowActionParameters']['UUID'], 'OutputName': 'Repeat Results'})
