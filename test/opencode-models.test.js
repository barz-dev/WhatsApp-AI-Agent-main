const test = require('node:test');
const assert = require('node:assert');

const OpencodeModels = require('../llama-agent/opencode/OpencodeModels');

const MODEL_WITH_VARIANTS = {
    providerID: 'opencode',
    id: 'muse-ember-1.1-free',
    name: 'Muse Ember 1.1 Free',
    variants: [
        { id: 'minimal', settings: { reasoningEffort: 'minimal' } },
        { id: 'low', settings: { reasoningEffort: 'low' } },
        { id: 'medium', settings: { reasoningEffort: 'medium' } },
        { id: 'high', settings: { reasoningEffort: 'high' } },
        { id: 'max', settings: { reasoningEffort: 'max' } }
    ]
};

const MODEL_NO_VARIANTS = {
    providerID: 'opencode',
    id: 'flint-v1.1-free',
    name: 'Flint 1.1 Free',
    variants: []
};

test('parse mempertahankan suffix #variant', () => {
    assert.deepEqual(OpencodeModels.parse('opencode/muse-ember-1.1-free#high'), {
        providerID: 'opencode',
        id: 'muse-ember-1.1-free',
        variant: 'high'
    });
    assert.deepEqual(OpencodeModels.parse('opencode/muse-ember-1.1-free'), {
        providerID: 'opencode',
        id: 'muse-ember-1.1-free'
    });
});

test('variantsOf dan variantIds membaca katalog model', () => {
    assert.deepEqual(OpencodeModels.variantIds(MODEL_WITH_VARIANTS), ['minimal', 'low', 'medium', 'high', 'max']);
    assert.equal(OpencodeModels.variantsOf(MODEL_WITH_VARIANTS)[3].settings.reasoningEffort, 'high');
    assert.deepEqual(OpencodeModels.variantsOf(MODEL_NO_VARIANTS), []);
    assert.deepEqual(OpencodeModels.variantIds(null), []);
});

test('resolveVariant mendukung nama dan nomor urut', () => {
    assert.equal(OpencodeModels.resolveVariant(MODEL_WITH_VARIANTS, 'low'), 'low');
    assert.equal(OpencodeModels.resolveVariant(MODEL_WITH_VARIANTS, 'MAX'), 'max');
    assert.equal(OpencodeModels.resolveVariant(MODEL_WITH_VARIANTS, '2'), 'low');
    assert.equal(OpencodeModels.resolveVariant(MODEL_WITH_VARIANTS, '9'), null);
    assert.equal(OpencodeModels.resolveVariant(MODEL_WITH_VARIANTS, 'ultra'), null);
    assert.equal(OpencodeModels.resolveVariant(MODEL_NO_VARIANTS, 'low'), null);
});

test('findModel dan withVariant membentuk ref yang benar', () => {
    const models = [MODEL_WITH_VARIANTS, MODEL_NO_VARIANTS];
    assert.equal(OpencodeModels.findModel(models, { providerID: 'opencode', id: 'flint-v1.1-free' }), MODEL_NO_VARIANTS);
    assert.equal(OpencodeModels.findModel(models, 'opencode/tidak-ada'), null);
    assert.deepEqual(OpencodeModels.withVariant('opencode/muse-ember-1.1-free', 'high'), {
        providerID: 'opencode',
        id: 'muse-ember-1.1-free',
        variant: 'high'
    });
    assert.deepEqual(OpencodeModels.withVariant('opencode/muse-ember-1.1-free#high'), {
        providerID: 'opencode',
        id: 'muse-ember-1.1-free'
    });
    assert.equal(OpencodeModels.format(OpencodeModels.withVariant('opencode/muse-ember-1.1-free', 'high')), 'opencode/muse-ember-1.1-free#high');
});

test('displayLine menampilkan variant dan menandai yang aktif', () => {
    const text = OpencodeModels.displayLine(MODEL_WITH_VARIANTS, {
        activeRef: { providerID: 'opencode', id: 'muse-ember-1.1-free', variant: 'high' },
        index: 1
    });
    assert.match(text, /\[AKTIF\]/);
    assert.match(text, /Variant : minimal, low, medium, high \[aktif\], max/);
});

test('variantDetail hanya menampilkan reasoningEffort', () => {
    assert.equal(OpencodeModels.variantDetail({ id: 'high', settings: { reasoningEffort: 'high', temperature: 1 } }), 'reasoningEffort: high');
    assert.equal(OpencodeModels.variantDetail({ id: 'flat' }), '');
});
