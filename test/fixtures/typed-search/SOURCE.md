# Where these fixtures come from

The `README.md` and the folders `datasets/`, `studies/`, `assets/` and `counts/` are a copy,
without a change, of `src/test/resources/fixtures/typed-search/` in
[consent](https://github.com/DataBiosphere/consent) at commit
`81c145b86150f9888ad8e7d7ebab460f366ce93e`.

The folders `registry/` and `self-test/` of consent are not copied: they are not fixtures, and
only the consent tests read them.

The `README.md` and the `source` of each fixture name documents in `docs/plans/` and test classes.
These are the documents and the tests of consent, not of duos-ui. In duos-ui, `typedSearchMock.ts`
loads the fixtures and mocks `DataSet.searchTyped` with them, and `contract.test.ts` checks the
client and the mock against each fixture.

Do not edit a fixture here. A change starts in consent; then copy the folder again and put the new
commit in this file.

## Compare the copy with consent

Run this in the root of duos-ui, with a consent checkout in `../consent`. It prints nothing when
the copy is the same. It does not compare the TypeScript files of this folder, which are of duos-ui.

```bash
tmp=$(mktemp -d)
git -C ../consent archive 81c145b86150f9888ad8e7d7ebab460f366ce93e src/test/resources/fixtures/typed-search \
  | tar -x -C "$tmp" --strip-components=5
diff -r -x registry -x self-test -x SOURCE.md -x '*.ts' "$tmp" test/fixtures/typed-search
```
