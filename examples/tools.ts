import { Tool } from '../src/index.js';
import { z } from 'zod';
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

export const fetchWeatherInfo = Tool.define({
    name: 'fetchWeatherInfo',
    description: 'Fetches realtime weather data by city name',
    inputSchema: z.object({
        city: z.string().describe("The city to get the weather for")
    }),
    execute: async ({ city }) => {
        const url = `https://wttr.in/${encodeURIComponent(city.toLowerCase())}?format=%C+%t`;
        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`Failed to fetch weather for ${city}`);
        }
        const data = await response.text();
        return { city, weatherInfo: data.trim() };
    }
});

export const execCli = Tool.define({
    name: 'executeCommandOnCli',
    description: 'Executes a command on the users device and returns output from stdout. Use cautiously.',
    inputSchema: z.object({
        command: z.string().describe("The shell command to execute")
    }),
    requiresApproval: true, // Stage 2 preparation
    execute: async ({ command }) => {
        // We will execute it, but since requiresApproval is true, Stage 2 will gate it.
        // For Stage 1, it runs directly but prints a warning in the Runner.
        const { stdout, stderr } = await execAsync(command);
        if (stderr) {
            return `Execution completed with stderr: ${stderr}\nstdout: ${stdout}`;
        }
        return stdout.trim();
    }
});
