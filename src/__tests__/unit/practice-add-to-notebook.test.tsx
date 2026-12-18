/**
 * 举一反三页面「加入错题本」功能测试
 * 生成新题后可将题目保存入原错题本：未作答/答对不携带错误答案，答错携带 wrongAnswerText + mistakeStatus
 */
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { translations } from '@/lib/translations';
import PracticePage from '@/app/practice/page';

vi.mock('next/navigation', () => ({
    useRouter: () => ({ back: vi.fn(), push: vi.fn() }),
    useSearchParams: () => new URLSearchParams('id=error-item-1'),
}));

vi.mock('@/contexts/LanguageContext', () => ({
    useLanguage: () => ({ t: translations.zh, language: 'zh' }),
}));

vi.mock('@/lib/frontend-logger', () => ({
    frontendLogger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() },
}));

vi.mock('@/components/markdown-renderer', () => ({
    MarkdownRenderer: ({ content }: { content: string }) => <div>{content}</div>,
}));

vi.mock('@/lib/api-client', () => ({
    apiClient: {
        get: vi.fn().mockResolvedValue({}),
        post: vi.fn(),
    },
}));

import { apiClient } from '@/lib/api-client';

const practiceQuestion = {
    questionText: '求解 2x - 3 = 7',
    answerText: 'x = 5',
    analysis: '移项得 2x = 10, x = 5',
    knowledgePoints: ['一元一次方程'],
    subject: '数学',
    subjectId: 'notebook-1',
};

function postCalls(url: string): Array<Record<string, unknown>> {
    return vi.mocked(apiClient.post).mock.calls
        .filter(([u]) => u === url)
        .map(([, body]) => body as Record<string, unknown>);
}

function findButtonByText(text: string): HTMLButtonElement {
    const button = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.includes(text)
    );
    if (!button) throw new Error(`button "${text}" not rendered`);
    return button;
}

async function waitFor(cond: () => boolean, desc: string, timeout = 2000): Promise<void> {
    const start = Date.now();
    while (!cond()) {
        if (Date.now() - start > timeout) throw new Error(`waitFor timeout: ${desc}`);
        await act(async () => {
            await new Promise((r) => setTimeout(r, 20));
        });
    }
}

let root: Root;

let container: HTMLDivElement;

beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    vi.mocked(apiClient.get).mockResolvedValue({});
    vi.mocked(apiClient.post).mockResolvedValue({});
});

afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.restoreAllMocks();
});

async function renderAndGenerate(subjectId: string | null = 'notebook-1'): Promise<void> {
    vi.mocked(apiClient.post).mockImplementation((url: string) => {
        if (url === '/api/practice/generate') {
            return Promise.resolve({ ...practiceQuestion, subjectId });
        }
        return Promise.resolve({});
    });
    act(() => {
        root.render(<PracticePage />);
    });
    act(() => {
        findButtonByText('生成练习题').click();
    });
    await waitFor(() => !!findButtonByTextOrNull('加入错题本'), '加入错题本按钮出现');
}

function findButtonByTextOrNull(text: string): HTMLButtonElement | null {
    return Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.includes(text)
    ) ?? null;
}

function setInputValue(value: string): void {
    const input = container.querySelector('input');
    if (!input) throw new Error('answer input not rendered');
    const setter = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype, 'value'
    )!.set!;
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('举一反三「加入错题本」', () => {
    it('未作答直接加入：payload 含题目字段与 subjectId，不含错误答案', async () => {
        await renderAndGenerate();

        act(() => {
            findButtonByText('加入错题本').click();
        });
        await waitFor(() => container.textContent?.includes('已加入错题本') ?? false, '已加入提示');

        const calls = postCalls('/api/error-items');
        expect(calls).toHaveLength(1);
        expect(calls[0]).toMatchObject({
            questionText: '求解 2x - 3 = 7',
            answerText: 'x = 5',
            analysis: '移项得 2x = 10, x = 5',
            knowledgePoints: ['一元一次方程'],
            subjectId: 'notebook-1',
        });
        expect(calls[0].wrongAnswerText).toBeUndefined();
        expect(calls[0].mistakeStatus).toBeUndefined();

        // 成功后按钮变为已加入态并禁用
        const addedBtn = findButtonByText('已加入错题本');
        expect(addedBtn.disabled).toBe(true);
    });

    it('答对后加入：payload 同样不携带错误答案字段', async () => {
        await renderAndGenerate();

        setInputValue('x = 5');
        act(() => {
            findButtonByText('提交答案').click();
        });
        await waitFor(() => container.textContent?.includes('回答正确') ?? false, '答对提示');

        act(() => {
            findButtonByText('加入错题本').click();
        });
        await waitFor(() => container.textContent?.includes('已加入错题本') ?? false, '已加入提示');

        const calls = postCalls('/api/error-items');
        expect(calls).toHaveLength(1);
        expect(calls[0].wrongAnswerText).toBeUndefined();
        expect(calls[0].mistakeStatus).toBeUndefined();
    });

    it('答错后加入：payload 携带 wrongAnswerText 与 mistakeStatus=wrong_attempt', async () => {
        await renderAndGenerate();

        setInputValue('答错的答案');
        act(() => {
            findButtonByText('提交答案').click();
        });
        await waitFor(() => container.textContent?.includes('答案有误') ?? false, '答错提示');

        act(() => {
            findButtonByText('加入错题本').click();
        });
        await waitFor(() => container.textContent?.includes('已加入错题本') ?? false, '已加入提示');

        const calls = postCalls('/api/error-items');
        expect(calls).toHaveLength(1);
        expect(calls[0].wrongAnswerText).toBe('答错的答案');
        expect(calls[0].mistakeStatus).toBe('wrong_attempt');
    });

    it('保存失败时显示错误文案且按钮恢复可点', async () => {
        await renderAndGenerate();
        vi.mocked(apiClient.post).mockImplementation((url: string) => {
            if (url === '/api/error-items') return Promise.reject(new Error('network'));
            return Promise.resolve({});
        });

        act(() => {
            findButtonByText('加入错题本').click();
        });
        await waitFor(
            () => container.textContent?.includes(translations.zh.practice.addFailed) ?? false,
            '失败文案'
        );

        const btn = findButtonByTextOrNull('加入错题本');
        expect(btn).not.toBeNull();
        expect(btn!.disabled).toBe(false);
    });

    it('原错题未关联错题本时提示且不发起保存请求', async () => {
        await renderAndGenerate(null);

        act(() => {
            findButtonByText('加入错题本').click();
        });
        await waitFor(
            () => container.textContent?.includes(translations.zh.practice.noNotebook) ?? false,
            '无错题本文案'
        );

        expect(postCalls('/api/error-items')).toHaveLength(0);
    });
});
