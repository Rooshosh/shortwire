"""Tests for the generator. They need no Mac: python3 -m unittest discover packs"""
import json
import plistlib
from pathlib import Path
import re
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parent))

import build  # noqa: E402
import shortwire  # noqa: E402
from shortcut import Shortcut, dictionary, number, text, truth, var  # noqa: E402

EVERYTHING = build.shortcuts(untested=True)

# iOS adds a shared Shortcut only if it allows every action in it. These it refused, on 28 December 2026 in iOS 27.0, with the words
#   Refusing to import shortcut with reasons: [WorkflowKit.WFShortcutSharingRejectionReason.nonAllowlistedAction(actionIdentifier: "...")]
# in the log of Shortcuts. simulate.py cannot notice: it writes to the library directly. Add what you find.
REFUSED = {
    'com.apple.reminders.ListEntity',                               # find reminder lists
    'com.apple.ShortcutsActions.PlayMusicTopHitAction',             # play music by name
}


def parameters(shortcut):
    return [a['WFWorkflowActionParameters'] for a in shortcut.actions]


def references(value):
    """Every UUID and variable name that a parameter points at."""
    if isinstance(value, dict):
        for key in 'OutputUUID', 'VariableName':
            if key in value:
                yield key, value[key]
        for inner in value.values():
            yield from references(inner)
    elif isinstance(value, list):
        for inner in value:
            yield from references(inner)


class Generated(unittest.TestCase):
    def test_same_source_gives_the_same_bytes(self):
        for first, second in zip(EVERYTHING, build.shortcuts(untested=True)):
            self.assertEqual(first.file(), second.file(), first.name)

    def test_files_can_be_read_back(self):
        for s in EVERYTHING:
            self.assertEqual(plistlib.loads(s.file())['WFWorkflowActions'], s.actions)

    def test_every_action_has_its_own_id(self):
        for s in EVERYTHING:
            ids = [p['UUID'] for p in parameters(s)]
            self.assertEqual(len(ids), len(set(ids)), s.name)

    def test_blocks_open_and_close_in_order(self):
        for s in EVERYTHING:
            open_ = []
            for p in parameters(s):
                mode = p.get('WFControlFlowMode')
                if mode == 0:
                    open_.append(p['GroupingIdentifier'])
                elif mode is not None:
                    self.assertEqual(open_[-1], p['GroupingIdentifier'], s.name)
                    if mode == 2:
                        open_.pop()
            self.assertEqual(open_, [], s.name)

    def test_everything_used_was_made_earlier(self):
        for s in EVERYTHING:
            made, depth = set(), 0
            for p in parameters(s):
                for kind, name in references({k: v for k, v in p.items() if k != 'WFVariableName'}):
                    if name.startswith('Repeat'):
                        self.assertEqual(name.split()[-1] if name[-1].isdigit() else '1', str(depth), f'{s.name}: {name}')
                    elif not (s.name == 'Shortwire' and name in ('forged', 'new')):      # empty until there is one
                        self.assertIn(name, made, f'{s.name}: {kind}')
                if 'WFRepeatCount' in p or 'WFControlFlowMode' in p and 'WFCondition' not in p and p['WFControlFlowMode'] == 0:
                    depth += 1
                if p.get('WFControlFlowMode') == 2 and p['GroupingIdentifier'] in self.repeats(s):
                    depth -= 1
                made.update({p['UUID'], p.get('WFVariableName')})

    @staticmethod
    def repeats(s):
        return {a['WFWorkflowActionParameters']['GroupingIdentifier'] for a in s.actions if '.repeat.' in a['WFWorkflowActionIdentifier']}

    def test_an_edit_in_one_command_leaves_the_ids_of_others_alone(self):
        def ids(names):
            pack = build.device.make(lambda name: name in names)
            return {p['UUID'] for p in parameters(pack)}
        self.assertLess(ids(['state']), ids(['battery', 'state']))


    def test_two_shortcuts_hold_everything(self):
        self.assertEqual([s.name for s in EVERYTHING], ['Shortwire', 'Shortwire Commands'])
        strings = {p['WFConditionalActionString'] for p in parameters(EVERYTHING[1]) if isinstance(p.get('WFConditionalActionString'), str)}
        self.assertLessEqual({c['name'] for p in build.packs(untested=True) for c in p.commands}, strings)
        for q in EVERYTHING[1].questions:
            self.assertIn('Listening', str(EVERYTHING[1].actions[q['ActionIndex']]))


class Shape(unittest.TestCase):
    def test_variables_in_text_are_counted_as_apple_does(self):
        made = text('\U0001f600', var('a'), ' and ', var('b'))['Value']
        self.assertEqual(sorted(made['attachmentsByRange']), ['{2, 1}', '{8, 1}'])

    def test_kinds_in_a_dictionary(self):
        items = dictionary({'a': 'x', 'n': number(1), 'b': True, 'r': truth(var('v')), 'd': {'k': 'x'}})['Value']['WFDictionaryFieldValueItems']
        self.assertEqual([i['WFItemType'] for i in items], [0, 3, 4, 4, 1])

    def test_repeat_in_a_repeat(self):
        s = Shortcut('x')
        with s.times(2) as outer:
            with s.each(var('list')) as inner:
                pass
        self.assertEqual([outer.source['VariableName'], inner.source['VariableName']], ['Repeat Index', 'Repeat Item 2'])


class Shortwire(unittest.TestCase):
    def test_asks_only_a_person(self):
        """Everything that waits for an answer is in the branch for a tap, never where a notification can lead. The one exception
        needs a setup line as input, and that Shortwire has none yet."""
        depth, tapped = 0, None
        for action in shortwire.dispatcher().actions:
            kind, p = action['WFWorkflowActionIdentifier'].split('.')[-1], action['WFWorkflowActionParameters']
            if kind == 'conditional':
                if p['WFControlFlowMode'] == 0 and 'ExtensionInput' in str(p.get('WFInput')):
                    tapped = p['GroupingIdentifier']
                if p['GroupingIdentifier'] == tapped:
                    depth = p['WFControlFlowMode']      # 0 woken, 1 tapped, 2 both
            if kind == 'alert' and p['WFAlertActionCancelButtonShown']:
                self.assertEqual(depth, 0)
            elif kind in ('ask', 'alert', 'choosefromlist'):
                self.assertEqual(depth, 1, kind)
        self.assertEqual(depth, 2)

    def test_holds_no_setup_line_and_keeps_it_to_itself(self):
        s = shortwire.dispatcher()
        self.assertEqual(s.questions, [])
        self.assertNotIn('WFStoredContentGlobalValue', str(s.actions))

    def test_notices_a_pack_that_is_there_twice(self):
        [made] = [p['WFMatchTextPattern'] for p in parameters(shortwire.dispatcher()) if isinstance(p.get('WFMatchTextPattern'), dict)]
        pattern = made['Value']['string'].replace('\ufffc', 'Shortwire Device')
        self.assertTrue(re.search(pattern, '\nShortwire Device\nShortwire Device\n'))
        self.assertTrue(re.search(pattern, '\nShortwire Device\nOther\nShortwire Device\n'))
        self.assertFalse(re.search(pattern, '\nShortwire Device\nShortwire Device 2\nMy Shortwire Device\n'))

    def test_what_counts_as_a_setup_line(self):
        [pattern] = [p['WFMatchTextPattern'] for p in parameters(shortwire.dispatcher()) if ' | ' in str(p.get('WFMatchTextPattern', '')).replace('\\|', '|')]
        good = 'https://ntfy.sh/sw-1-jobs/raw?poll=1&since=2m | https://ntfy.sh/sw-1-answers | ' + 'k' * 64 + ' |'
        self.assertTrue(re.match(pattern, good))
        for bad in ' |  |  |', good.replace('k', ''), good.replace('https://ntfy.sh/sw-1-answers', ''), 'x' + good:
            self.assertFalse(re.match(pattern, bad), bad)

    def test_a_link_can_only_set_up_what_has_no_line_yet(self):
        actions = [(a['WFWorkflowActionIdentifier'].split('.')[-1], a['WFWorkflowActionParameters']) for a in shortwire.dispatcher().actions]
        at = next(i for i, (kind, p) in enumerate(actions) if kind == 'alert')
        open_ = [p for kind, p in actions[:at] if kind == 'conditional' and p['WFControlFlowMode'] == 0]
        self.assertEqual([p['WFCondition'] for p in open_], [100, 101, 100])         # input, no line, a line in the input
        self.assertIn("'line'", str(open_[1]['WFInput']))
        self.assertTrue(actions[at][1]['WFAlertActionCancelButtonShown'])

    def test_tells_the_computer_only_after_it_was_set_up(self):
        actions = [a['WFWorkflowActionParameters'] for a in shortwire.dispatcher().actions]
        at = next(i for i, p in enumerate(actions) if p.get('WFHTTPMethod') == 'POST')
        open_ = []
        for p in actions[:at]:
            if p.get('WFControlFlowMode') == 0:
                open_.append(str(p.get('WFInput')))
            elif p.get('WFControlFlowMode') == 2:
                open_.pop()
        self.assertIn("'new'", open_[0])
        self.assertIn('wake', open_[1])

    def test_what_a_link_may_hold(self):
        good = '{"v":1,"jobs":"https://ntfy.sh/sw-1-jobs/raw?poll=1&since=2m","answers":"https://ntfy.sh/sw-1-answers?firebase=no","key":"' + 'a' * 64 + '","relay_key":"b"}'
        self.assertTrue(re.match(shortwire.LINE, good))
        for bad in '', 'shortwire', good[:-1], good.replace('https://ntfy.sh/sw-1-jobs', 'file:///x'), good.replace('a' * 64, 'a'), 'x' + good:
            self.assertFalse(re.match(shortwire.LINE, bad), bad)

    def test_starts_from_bark_only(self):
        [automation] = shortwire.dispatcher().automations
        self.assertEqual(automation['WFTriggerSerializedParameters']['SelectedApps']['BundleIdentifier'], 'me.fin.bark')

    def test_remembers_the_job_before_running_it(self):
        order = [a['WFWorkflowActionIdentifier'].split('.')[-1] for a in shortwire.dispatcher().actions]
        remembered = len(order) - 1 - order[::-1].index('setstoredcontent')
        self.assertLess(order.index('hash'), remembered)
        self.assertLess(remembered, order.index('runworkflow'))


class Catalog(unittest.TestCase):
    def test_is_up_to_date(self):
        self.assertEqual(json.loads(build.CATALOG.read_text()), json.loads(json.dumps(build.catalog())), 'run packs/build.py')

    def test_every_command_has_been_tested(self):
        for command in build.catalog()['commands']:
            self.assertTrue(command['tested'], command['name'])

    def test_nothing_in_tested_json_is_unknown(self):
        self.assertLessEqual(set(build.tested()), {c['name'] for p in build.packs(untested=True) for c in p.commands})

    def test_untested_commands_are_listed(self):
        listed = set(re.findall(r'^- `([a-z.-]+)`', (build.HERE / 'UNTESTED.md').read_text(), re.M))
        left = {c['name'] for p in build.packs(untested=True) for c in p.commands} - set(build.tested())
        self.assertEqual(listed, left)

    def test_names_and_arguments(self):
        commands = [c for p in build.packs(untested=True) for c in p.commands]
        self.assertEqual(len(commands), len({c['name'] for c in commands}))
        for command in commands:
            self.assertIn(command['kind'], ('read', 'change'))
            for argument in command['args']:
                self.assertIn(argument['type'], ('string', 'number', 'boolean'))
                self.assertNotEqual(argument['name'], 'command')

    def test_nothing_that_ios_refuses_to_import(self):
        for s in EVERYTHING:
            for action in s.actions:
                app_action = action['WFWorkflowActionParameters'].get('AppIntentDescriptor', {})
                names = {action['WFWorkflowActionIdentifier'], f"{app_action.get('BundleIdentifier')}.{app_action.get('AppIntentIdentifier')}"}
                self.assertFalse(names & REFUSED, s.name)

    def test_nothing_is_changed_or_read_by_title_without_comparing_it(self):
        """Find once gave another note than the one asked for. These act only inside a comparison of the title, or after one that failed."""
        acts = ('appendnote', 'setters.reminders')
        for pack in build.packs(untested=True):
            compared, open_, seen = set(), [], 0
            for action in pack.actions:
                p, kind = action['WFWorkflowActionParameters'], action['WFWorkflowActionIdentifier']
                if kind.endswith('conditional'):
                    if p['WFControlFlowMode'] == 0:
                        asked = "'DictionaryKey': 'title'" in str(p.get('WFConditionalActionString', ''))
                        open_.append((p['WFCondition'], asked))
                    elif p['WFControlFlowMode'] == 2:
                        condition, asked = open_.pop()
                        if condition == 5 and asked:
                            compared.add(len(open_))            # "is not" ended in an answer, so what follows is the right one
                        compared = {depth for depth in compared if depth <= len(open_)}
                if kind.endswith(acts):
                    seen += 1
                    self.assertTrue((4, True) in open_ or compared, f'{pack.name}: {kind}')
            self.assertEqual(seen, {'Shortwire Notes': 1, 'Shortwire Reminders': 3}.get(pack.name, 0), pack.name)

    def test_nothing_sends_calls_deletes_or_pays(self):
        for s in EVERYTHING:
            for action in s.actions:
                self.assertNotRegex(action['WFWorkflowActionIdentifier'].lower(), r'message|mail|call|delete|remove|pay|wallet|health|workout')


if __name__ == '__main__':
    unittest.main()
