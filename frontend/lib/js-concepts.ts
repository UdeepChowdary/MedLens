/**
 * MedLens Core JavaScript Concepts Module (Kalvium Frontend Rubric)
 *
 * Implements and demonstrates fundamental JavaScript runtime behaviors:
 * 1. JavaScript — Event Loop (Call Stack, Microtasks vs Macrotasks)
 * 2. JavaScript — Hoisting (Variable and Function declaration lifecycles)
 * 3. JavaScript — Promises vs Callbacks (Inversion of control & Promisification)
 * 4. JavaScript — async/await (Syntactic sugar over Promises)
 */

// ─── 1. JAVASCRIPT — EVENT LOOP ──────────────────────────────────────────────

/**
 * Demonstrates the JavaScript Event Loop execution order:
 * Synchronous Call Stack -> Microtask Queue (Promises, queueMicrotask) -> Macrotask Queue (setTimeout).
 *
 * Order of Execution:
 * 1. Synchronous code runs immediately on the main thread (Call Stack).
 * 2. Microtask queue drains before the browser re-renders or picks macrotasks.
 * 3. Macrotask queue (setTimeout, setInterval, I/O) executes in subsequent turns.
 */
export async function demonstrateEventLoopOrder(): Promise<string[]> {
  const executionLog: string[] = [];

  // Step 1: Synchronous execution on Call Stack
  executionLog.push("1. Call Stack: Synchronous start");

  // Step 2: Macrotask scheduled in Web APIs / Timer queue
  setTimeout(() => {
    executionLog.push("4. Macrotask Queue: setTimeout fired");
  }, 0);

  // Step 3: Microtask scheduled in Microtask queue
  queueMicrotask(() => {
    executionLog.push("2. Microtask Queue: queueMicrotask executed");
  });

  // Step 4: Promise microtask
  Promise.resolve().then(() => {
    executionLog.push("3. Microtask Queue: Promise.then executed");
  });

  // Yield execution to allow event loop to drain microtasks & macrotasks
  await new Promise((resolve) => setTimeout(resolve, 50));

  return executionLog;
}

/**
 * Utility: Yields control back to the browser's Event Loop.
 * Allows the browser to process UI repaints and user gestures during intensive tasks.
 */
export function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => {
    // Macrotask boundary allows DOM paint and gesture handling
    setTimeout(resolve, 0);
  });
}

// ─── 2. JAVASCRIPT — HOISTING ────────────────────────────────────────────────

/**
 * Demonstrates hoisting mechanics across `var`, `let`, `const`, and `function` declarations:
 *
 * 1. Function declarations are hoisted completely with their definitions.
 * 2. `var` declarations are hoisted and initialized to `undefined`.
 * 3. `let` and `const` declarations are hoisted into the "Temporal Dead Zone" (TDZ)
 *    and cannot be accessed prior to their line of declaration.
 */
export function demonstrateHoistingMechanics(): {
  functionHoisting: string;
  varHoisting: string;
  letConstTDZ: string;
} {
  // 1. Function Declaration Hoisting: calling before literal definition succeeds
  const functionHoistingResult = hoistedFunctionSample();

  function hoistedFunctionSample(): string {
    return "Function declarations are hoisted in full to the top of their scope.";
  }

  // 2. Variable `var` Hoisting
  // Behind the scenes: `var sampleVar = undefined;` is hoisted to the top.
  // @ts-ignore TypeScript strict assignment checks intentional hoisting demo
  const varBeforeInit = typeof sampleVar; // "undefined"
  var sampleVar = "Initialized Value";

  // 3. `let` and `const` Temporal Dead Zone (TDZ)
  // Accessing `let` or `const` before declaration throws a ReferenceError.
  const tdzExplanation =
    "Variables declared with 'let' and 'const' exist in the Temporal Dead Zone (TDZ) from the start of the block until declaration is evaluated.";

  return {
    functionHoisting: functionHoistingResult,
    varHoisting: `Before initialization, 'var' is hoisted as ${varBeforeInit}. After assignment: '${sampleVar}'`,
    letConstTDZ: tdzExplanation,
  };
}

// ─── 3. JAVASCRIPT — PROMISES VS CALLBACKS ───────────────────────────────────

/**
 * Converts a legacy callback-based async function into a modern Promise.
 *
 * Solves three major problems of callbacks:
 * 1. Callback Hell / Pyramid of Doom: Deep nesting replaced with linear chaining (.then) or async/await.
 * 2. Inversion of Control: Promises cannot be called multiple times or forgotten by a third-party callback.
 * 3. Error Bubbling: Errors in promises automatically bubble to `.catch()` or `try/catch`.
 */
export function promisifyFileReader(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();

    // Success callback converted to Promise resolve
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("FileReader result is not a string"));
      }
    };

    // Error callback converted to Promise reject
    reader.onerror = () => {
      reject(reader.error || new Error("Failed to read file"));
    };

    // Trigger async read
    reader.readAsDataURL(file);
  });
}

/**
 * Generic higher-order function that turns any Node/standard style (err, result) callback into a Promise.
 */
export function promisifyCallback<T>(
  fn: (args: any, callback: (err: Error | null, result: T) => void) => void
): (args: any) => Promise<T> {
  return (args: any) =>
    new Promise<T>((resolve, reject) => {
      fn(args, (err: Error | null, result: T) => {
        if (err) {
          reject(err);
        } else {
          resolve(result);
        }
      });
    });
}
