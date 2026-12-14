import { describe, expect, it } from 'vitest';
import { generate, jsonToTypes, LANGS, TypesError } from './types';

describe('typescript', () => {
  it('infers nested objects, arrays and optional fields', () => {
    const out = jsonToTypes('{"id":1,"name":"a","tags":["x"],"owner":{"email":"e"},"items":[{"a":1},{"a":2,"b":true}]}', 'ts');
    expect(out).toContain('export interface Root {');
    expect(out).toContain('id: number;');
    expect(out).toContain('tags: string[];');
    expect(out).toContain('owner: Owner;');
    expect(out).toContain('items: Item[];');
    expect(out).toContain('b?: boolean;');
  });
  it('makes unions and quotes odd keys', () => {
    const out = jsonToTypes('{"a-b":[1,"x",null]}', 'ts');
    expect(out).toContain('"a-b": (number | string | null)[];');
  });
  it('handles a root array of primitives', () => expect(jsonToTypes('[1,2]', 'ts')).toBe('export type Root = number[];'));
  it('merges integers and floats inside a union', () => {
    expect(jsonToTypes('{"a":[1,"x",1.5]}', 'ts')).toContain('a: (number | string)[];');
  });
  it('falls back to Root for an empty name', () => expect(jsonToTypes('{"a":1}', 'ts', '')).toContain('interface Root'));
  it('avoids built-in type names', () => expect(jsonToTypes('{"error":{"a":1}}', 'ts')).toContain('interface ErrorModel'));
  it('rejects invalid JSON', () => expect(() => jsonToTypes('{', 'ts')).toThrow(TypesError));
  it('does not clash names', () => {
    const out = jsonToTypes('{"a":{"x":1},"b":{"a":{"y":1}}}', 'ts');
    expect(out.match(/interface A\b/g)?.length).toBe(1);
    expect(out).toContain('interface A2');
  });
  it('supports type aliases, readonly, no export and nullable instead of optional', () => {
    const out = generate('{"a":1}\n{"a":2,"b":"x"}', { lang: 'ts', ts: { style: 'type', readonly: true, exportKw: false, missing: 'nullable' } });
    expect(out).toContain('type Root = {');
    expect(out).not.toContain('export');
    expect(out).toContain('readonly a: number;');
    expect(out).toContain('readonly b: string | null;');
  });
  it('merges several JSON documents, one per line, as samples', () => {
    const out = generate('{"a":1}\n{"a":2,"b":"x"}\n', { lang: 'ts' });
    expect(out).toContain('a: number;');
    expect(out).toContain('b?: string;');
  });
  it('reports the first error when neither JSON nor JSON Lines', () => {
    expect(() => generate('{"a":1}\n{oops}', { lang: 'ts' })).toThrow(TypesError);
  });
});

describe('csharp', () => {
  it('maps types and names', () => {
    const out = jsonToTypes('{"user_id":1,"price":1.5,"ok":true,"list":[{"n":"x"}],"maybe":null}', 'csharp');
    expect(out).toContain('public class Root');
    expect(out).toContain('[JsonPropertyName("user_id")]');
    expect(out).toContain('public long UserId { get; set; }');
    expect(out).toContain('public double Price { get; set; }');
    expect(out).toContain('public List<ListItem> List');
  });
  it('keeps property names unique and distinct from the class', () => {
    const out = jsonToTypes('{"user_id":1,"userId":2,"address":{"address":1},"toString":3}', 'csharp');
    expect(out).toContain('UserId2');
    expect(out).toContain('class Address\n{\n  [JsonPropertyName("address")]\n  public long Address2');
    expect(out).toContain('ToStringValue');
  });
  it('can write records with Newtonsoft attributes and arrays', () => {
    const out = generate('{"user_id":1,"tags":["a"]}', { lang: 'csharp', csharp: { record: true, lib: 'newtonsoft', array: true, nullableRefs: true } });
    expect(out).toContain('using Newtonsoft.Json;');
    expect(out).toContain('public record Root(');
    expect(out).toContain('[property: JsonProperty("user_id")] long UserId');
    expect(out).toContain('string[] Tags');
    expect(out).not.toContain('System.Collections.Generic');
  });
  it('uses DateTime, DateOnly and Guid only when detection is on', () => {
    const sample = '{"at":"2024-05-01T10:00:00Z","day":"2024-05-01","id":"123e4567-e89b-12d3-a456-426614174000"}';
    const on = generate(sample, { lang: 'csharp', detect: true });
    expect(on).toContain('using System;');
    expect(on).toContain('DateTime At');
    expect(on).toContain('DateOnly Day');
    expect(on).toContain('Guid Id');
    const off = generate(sample, { lang: 'csharp' });
    expect(off).not.toContain('using System;');
    expect(off).toContain('string At');
  });
  it('can leave out nullable reference marks', () => {
    const out = generate('{"a":null}', { lang: 'csharp', csharp: { record: false, lib: 'stj', array: false, nullableRefs: false } });
    expect(out).toContain('public object A');
    expect(out).not.toContain('object?');
  });
});

describe('go', () => {
  it('writes structs with json tags, pointers and omitempty for missing fields', () => {
    const out = generate('{"user_id":1,"name":"a"}\n{"user_id":2}', { lang: 'go' });
    expect(out).toContain('package model');
    expect(out).toMatch(/UserId\s+int64\s+`json:"user_id"`/);
    expect(out).toMatch(/Name\s+\*string\s+`json:"name,omitempty"`/);
  });
  it('can skip pointers and imports time when detecting dates', () => {
    const out = generate('{"at":"2024-05-01T10:00:00Z","b":1}\n{"b":2}', { lang: 'go', detect: true, go: { pointers: false } });
    expect(out).toContain('import (\n\t"time"\n)');
    expect(out).toMatch(/At\s+time\.Time\s+`json:"at,omitempty"`/);
  });
  it('maps arrays and unions', () => {
    const out = generate('{"a":[1,"x"],"b":[{"c":1}]}', { lang: 'go' });
    expect(out).toMatch(/A\s+\[\]any/);
    expect(out).toMatch(/B\s+\[\]B/);
  });
});

describe('python', () => {
  it('writes dataclasses with required fields first and renames keywords', () => {
    const out = generate('{"user_id":1,"class":"a"}\n{"user_id":2,"class":"b","note":"x"}', { lang: 'python' });
    expect(out).toContain('from __future__ import annotations');
    expect(out).toContain('from dataclasses import dataclass');
    expect(out).toContain('@dataclass\nclass Root:');
    expect(out).toContain('class_: str  # JSON key: "class"');
    expect(out.indexOf('user_id: int')).toBeLessThan(out.indexOf('note: str | None = None'));
  });
  it('writes pydantic models with aliases', () => {
    const out = generate('{"userId":1}', { lang: 'python', python: { style: 'pydantic' } });
    expect(out).toContain('from pydantic import BaseModel, ConfigDict, Field');
    expect(out).toContain('user_id: int = Field(alias="userId")');
    expect(out).toContain('populate_by_name=True');
  });
  it('writes TypedDict, with the functional form for odd keys', () => {
    const plain = generate('{"a":1}\n{"a":2,"b":1}', { lang: 'python', python: { style: 'typeddict' } });
    expect(plain).toContain('class Root(TypedDict):');
    expect(plain).toContain('b: NotRequired[int]');
    const odd = generate('{"a-b":1}', { lang: 'python', python: { style: 'typeddict' } });
    expect(odd).toContain('TypedDict("Root", {');
    expect(odd).toContain('"a-b": int');
  });
  it('merges imports from the same module', () => {
    const out = generate('{"at":"2024-05-01T10:00:00Z","day":"2024-05-01"}', { lang: 'python', detect: true });
    expect(out).toContain('from datetime import date, datetime');
  });
});

describe('java and kotlin', () => {
  it('writes records with Jackson names, boxed types for optional fields', () => {
    const out = generate('{"user_id":1,"on":true}\n{"user_id":2}', { lang: 'java' });
    expect(out).toContain('import com.fasterxml.jackson.annotation.JsonProperty;');
    expect(out).toContain('public record Root(');
    expect(out).toContain('@JsonProperty("user_id") long userId');
    expect(out).toContain('@JsonProperty("on") Boolean on');
  });
  it('can write classes and avoids keywords', () => {
    const out = generate('{"class":1,"list":[1]}', { lang: 'java', java: { record: false } });
    expect(out).toContain('public class Root {');
    expect(out).toContain('public long classValue;');
    expect(out).toContain('public List<Long> list;');
  });
  it('writes Kotlin data classes with SerialName and defaults for missing fields', () => {
    const out = generate('{"user_id":1}\n{"user_id":2,"note":"x"}', { lang: 'kotlin' });
    expect(out).toContain('@Serializable\ndata class Root(');
    expect(out).toContain('@SerialName("user_id") val userId: Long');
    expect(out).toContain('@SerialName("note") val note: String? = null');
  });
});

describe('rust and json schema', () => {
  it('writes serde structs with renames, raw identifiers and Option for missing fields', () => {
    const out = generate('{"user_id":1,"type":"a"}\n{"user_id":2}', { lang: 'rust' });
    expect(out).toContain('use serde::{Deserialize, Serialize};');
    expect(out).toContain('pub user_id: i64,');
    expect(out).toContain('pub r#type: Option<String>,');
    expect(out).not.toContain('rename = "type"');
    expect(out).toContain('skip_serializing_if = "Option::is_none"');
  });
  it('writes a valid JSON Schema with required fields and formats', () => {
    const schema = JSON.parse(generate('[{"id":1,"at":"2024-05-01T10:00:00Z"},{"id":2}]', { lang: 'jsonschema', detect: true }));
    expect(schema.$schema).toContain('2020-12');
    expect(schema.type).toBe('array');
    expect(schema.items.required).toEqual(['id']);
    expect(schema.items.properties.at).toEqual({ type: 'string', format: 'date-time' });
  });
});

describe('detection and limits', () => {
  it('turns a field that is sometimes a date and sometimes text into text', () => {
    const out = generate('[{"d":"2024-05-01"},{"d":"soon"}]', { lang: 'go', detect: true });
    expect(out).toMatch(/D\s+string/);
  });
  it('rejects too large input', () => {
    expect(() => generate('[' + '1,'.repeat(300_000) + '1]', { lang: 'ts' })).toThrow(/too large/);
  });
  it('rejects JSON nested too deeply', () => {
    expect(() => generate('['.repeat(60) + ']'.repeat(60), { lang: 'ts' })).toThrow(/too deeply/);
  });
  it('produces output for every language from one sample', () => {
    for (const l of LANGS) expect(generate('{"a":{"b":[1,2]},"c":null}', { lang: l.id }).length).toBeGreaterThan(20);
  });
  it('asks for JSON when the input is empty', () => expect(() => generate('  ', { lang: 'ts' })).toThrow(/Paste some JSON/));
});

describe('odd keys and reserved words', () => {
  it('escapes $ in Kotlin and avoids invalid TypedDict class keys', () => {
    expect(generate('{"$ref":"x"}', { lang: 'kotlin' })).toContain('@SerialName("\\$ref")');
    const td = generate('{"$ref":"x"}', { lang: 'python', python: { style: 'typeddict' } });
    expect(td).toContain('TypedDict("Root", {');
  });
  it('declares TypedDict dependencies before use', () => {
    const out = generate('{"a-b":{"y":1}}', { lang: 'python', python: { style: 'typeddict' } });
    expect(out.indexOf('class AB')).toBeLessThan(out.indexOf('Root = TypedDict'));
  });
  it('keeps a real null in NotRequired and does not add None twice', () => {
    const td = generate('{"a":"x"}\n{"a":null}\n{}', { lang: 'python', python: { style: 'typeddict' } });
    expect(td).toContain('a: NotRequired[str | None]');
    const dc = generate('{"a":[1,null]}\n{}', { lang: 'python' });
    expect(dc).toContain('a: list[int | None] | None = None');
  });
  it('renames Python fields that shadow types', () => {
    const out = generate('{"date":"x","list":1}', { lang: 'python', python: { style: 'pydantic' } });
    expect(out).toContain('date_: str = Field(alias="date")');
    expect(out).toContain('list_: int = Field(alias="list")');
  });
  it('handles Rust reserved words', () => {
    const out = generate('{"self":1,"try":2,"final":3}', { lang: 'rust' });
    expect(out).toContain('pub self_: i64');
    expect(out).toContain('rename = "self"');
    expect(out).toContain('pub r#try: i64');
    expect(out).toContain('pub r#final: i64');
  });
  it('avoids Java record component names that are Object methods and keeps one public type', () => {
    const out = generate('{"hashCode":1,"toString":"x","inner":{"a":1}}', { lang: 'java' });
    expect(out).toContain('long hashCodeValue');
    expect(out).toContain('String toStringValue');
    expect(out.match(/public /g)?.length).toBe(1);
  });
  it('does not lose Go keys that cannot be tags', () => {
    const out = generate('{"-":1,"a,b":2}', { lang: 'go' });
    expect(out).toContain('`json:"-,"`');
    expect(out).toContain('cannot be written in a struct tag');
  });
  it('treats dates without a zone as plain strings and uses string for Go dates', () => {
    expect(generate('{"a":"2024-01-01 10:00"}', { lang: 'go', detect: true })).toMatch(/A\s+string/);
    expect(generate('{"a":"2024-01-01"}', { lang: 'go', detect: true })).toMatch(/A\s+string/);
  });
  it('stays fast on many different keys and rejects absurd field counts', () => {
    const rows = Array.from({ length: 3000 }, (_, i) => `{"k${i}":1}`).join(',');
    expect(() => generate(`[${rows}]`, { lang: 'ts' })).toThrow(/different fields/);
    const t = Date.now();
    generate(`[${Array.from({ length: 1500 }, (_, i) => `{"k${i}":1}`).join(',')}]`, { lang: 'ts' });
    expect(Date.now() - t).toBeLessThan(2000);
  });
});
