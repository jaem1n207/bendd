'use client';

import { useDemoCompletion } from '@/components/observability';

import { shuffleInputSchema, useShuffleDemo } from '@/components/shuffle';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { createMDXComponent } from '@/mdx/common/create-mdx-component';
import { z } from 'zod';

const ShuffleLettersDemoSchema = z.object({
  initialText: z.string().optional().default('한글 English 123 @#$%'),
  initialIterations: z
    .number()
    .min(shuffleInputSchema.properties.iterations.minimum)
    .max(shuffleInputSchema.properties.iterations.maximum)
    .optional()
    .default(8),
  initialFps: z
    .number()
    .min(shuffleInputSchema.properties.fps.minimum)
    .max(shuffleInputSchema.properties.fps.maximum)
    .optional()
    .default(30),
});

type ShuffleLettersDemoProps = z.infer<typeof ShuffleLettersDemoSchema>;

function ShuffleLettersDemo({
  initialText = '한글 English 123 @#$%',
  initialIterations = 15,
  initialFps = 40,
}: ShuffleLettersDemoProps) {
  const reportComplete = useDemoCompletion('shuffle-letters');
  const {
    text,
    setText,
    iterations,
    setIterations,
    fps,
    setFps,
    isAnimating,
    animatedTextRef,
    handleSubmit,
    isValid,
  } = useShuffleDemo(
    { text: initialText, iterations: initialIterations, fps: initialFps },
    reportComplete
  );

  return (
    <div className="mt-6 flex flex-col items-center gap-4 rounded-lg border border-gray-200 bg-secondary p-6">
      <div className="mb-4 text-center">
        <h3 className="mb-2 text-xl font-bold">Shuffle Letters Playground</h3>
        <p className="text-sm text-secondary-foreground dark:text-secondary-foreground">
          `iterations`와 `fps` 값을 조정하여 애니메이션 효과를 실험해보세요
        </p>
      </div>

      <form
        aria-label="Shuffle letters playground"
        toolname="run_shuffle_letters"
        tooldescription="Runs the shuffle letters animation with visible form values."
        toolautosubmit=""
        onSubmit={handleSubmit}
        className="w-full max-w-md space-y-4"
      >
        <div>
          <label htmlFor="text" className="mb-2 block text-sm font-medium">
            텍스트
          </label>
          <Input
            id="text"
            name="text"
            type="text"
            value={text || ''}
            onChange={e => setText(e.target.value)}
            toolparamdescription="Text to animate with the shuffle letters effect."
            required
          />
        </div>

        <div className="flex gap-4">
          <div className="flex-1">
            <label
              htmlFor="iterations"
              className="mb-2 block text-sm font-medium"
            >
              iterations (1-50)
            </label>
            <Input
              id="iterations"
              name="iterations"
              type="number"
              value={iterations}
              onChange={e => setIterations(Number(e.target.value))}
              min={shuffleInputSchema.properties.iterations.minimum}
              max={shuffleInputSchema.properties.iterations.maximum}
              toolparamdescription="Number of random character replacements per letter. Use 1 through 50."
              required
            />
          </div>
          <div className="flex-1">
            <label htmlFor="fps" className="mb-2 block text-sm font-medium">
              fps (1-60)
            </label>
            <Input
              id="fps"
              name="fps"
              type="number"
              value={fps}
              onChange={e => setFps(Number(e.target.value))}
              min={shuffleInputSchema.properties.fps.minimum}
              max={shuffleInputSchema.properties.fps.maximum}
              toolparamdescription="Animation frames per second. Use 1 through 60."
              required
            />
          </div>
        </div>

        <Button
          type="submit"
          disabled={!isValid || isAnimating}
          className="w-full"
        >
          {isAnimating ? 'Shuffling...' : 'Shuffle'}
        </Button>
      </form>

      <div className="w-full max-w-md rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-600 dark:bg-gray-800">
        <h4 className="mb-3 text-center text-lg font-semibold">결과</h4>
        <div
          ref={animatedTextRef}
          className="min-h-8 break-words py-2 text-center text-lg font-medium"
        >
          {text}
        </div>
      </div>

      <div className="w-full max-w-md space-y-1 text-xs text-gray-500 dark:text-gray-400">
        <p>
          • 텍스트를 입력하고 옵션을 조정한 후 &quot;Shuffle&quot; 버튼을
          클릭하세요
        </p>
        <p>• 애니메이션 중 ESC 키로 언제든 중단할 수 있습니다</p>
        <p>• iterations: 각 문자당 랜덤 변환 횟수</p>
        <p>• fps: 초당 프레임 수 (높을수록 빠름)</p>
      </div>
    </div>
  );
}

export const MDXShuffleLettersDemo = createMDXComponent(
  ShuffleLettersDemo,
  ShuffleLettersDemoSchema
);
